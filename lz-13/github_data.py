"""Read-only сбор показателей GameZone через GitHub REST API."""

import os
import re
from collections import Counter
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

import requests


SPRINT_SOURCE = "Показатели спринтов ЛЗ 9 с дополнительными расчётными показателями коммитов и PR."
SPRINT_1 = {
    "period": "26.10–01.11.2026",
    "metrics": {
        "Барлық тапсырма": 38, "Спринтте аяқталған": 3, "Барлық аяқталған": 19,
        "Қалғаны": 19, "Коммиттер": 12, "Біріктірілген PR": 3,
        "Cycle Time (күн)": 4, "P85 (күн)": 5, "WIP": 2.71, "Review (күн)": 2.67,
    },
}
SPRINT_2 = {
    "period": "02.11–08.11.2026",
    "metrics": {
        "Барлық тапсырма": 38, "Спринтте аяқталған": 5, "Барлық аяқталған": 24,
        "Қалғаны": 14, "Коммиттер": 18, "Біріктірілген PR": 5,
        "Cycle Time (күн)": 3, "P85 (күн)": 4.2, "WIP": 1.57, "Review (күн)": 1.6,
    },
}

PRIORITY = re.compile(r"^(?:(?:priority|басымдық|приоритет) )?(?:p[01]|high|critical|urgent|high priority)$")


def pages(session, url, params=None, key=None):
    params = {"per_page": 100, **(params or {})}
    while url:
        response = session.get(url, params=params, timeout=30)
        response.raise_for_status()
        data = response.json()
        if key and data.get("total_count", 0) > 1000:
            raise RuntimeError("GitHub Actions API ограничивает выдачу 1000 запусками за период.")
        yield from data[key] if key else data
        url = response.links.get("next", {}).get("url")
        params = None


def has_priority(issue):
    return any(
        PRIORITY.fullmatch(re.sub(r"[\s:_-]+", " ", label["name"].casefold()).strip())
        for label in issue["labels"]
    )


def collect_weekly(now=None):
    end = (now or datetime.now(timezone.utc)).astimezone(timezone.utc).replace(microsecond=0)
    start = end - timedelta(days=7)
    since, until = (date.strftime("%Y-%m-%dT%H:%M:%SZ") for date in (start, end))

    def in_period(value):
        return bool(value) and start <= datetime.fromisoformat(value.replace("Z", "+00:00")) < end

    owner = quote(os.getenv("GITHUB_OWNER") or "zekochka", safe="")
    repo = quote(os.getenv("GITHUB_REPO") or "gameZone", safe="")
    base = f"https://api.github.com/repos/{owner}/{repo}"
    with requests.Session() as session:
        session.headers.update({"Accept": "application/vnd.github+json"})
        if token := os.getenv("GITHUB_TOKEN"):
            session.headers["Authorization"] = f"Bearer {token}"
        issues = [issue for issue in pages(session, f"{base}/issues", {"state": "all"})
                  if "pull_request" not in issue]
        open_issues = [issue for issue in issues if issue["state"] == "open"]
        closed_this_week = [issue for issue in issues if issue["state"] == "closed" and in_period(issue["closed_at"])]
        priority = [issue for issue in open_issues if has_priority(issue)]
        unassigned = [issue for issue in open_issues if not issue["assignees"]]
        commits = sum(in_period(item["commit"]["committer"]["date"]) for item in
                      pages(session, f"{base}/commits", {"since": since, "until": until}))
        opened, merged = [], []
        for pr in pages(session, f"{base}/pulls", {"state": "all", "sort": "updated", "direction": "desc"}):
            if datetime.fromisoformat(pr["updated_at"].replace("Z", "+00:00")) < start:
                break
            if in_period(pr["created_at"]):
                opened.append(pr["number"])
            if in_period(pr["merged_at"]):
                merged.append(pr["number"])
        runs = [run for run in pages(session, f"{base}/actions/runs",
                                     {"created": f"{since}..{until}"}, key="workflow_runs")
                if in_period(run["created_at"])]
    run_results = Counter(run["conclusion"] or run["status"] for run in runs)

    # В отчёт попадают только агрегаты и публичные номера задач и PR.
    return {
        "period": f"{since} — {until} (UTC)",
        "metrics": {
            "Барлық Issue": len(issues), "Ашық Issue": len(open_issues),
            "Жабық Issue": len(issues) - len(open_issues),
            "Кезеңде жабылған Issue": len(closed_this_week),
            "Негізгі тармақтағы коммиттер": commits,
            "Кезеңде ашылған PR": len(opened), "Кезеңде біріктірілген PR": len(merged),
            "GitHub Actions іске қосылымдары": len(runs),
            "Ашық басымдықты тапсырмалар": len(priority),
            "Орындаушысы жоқ ашық тапсырмалар": len(unassigned),
        },
        "details": {
            "Кезеңде жабылған Issue": sorted(issue["number"] for issue in closed_this_week),
            "Ашық басымдықты тапсырмалар": sorted(issue["number"] for issue in priority),
            "Орындаушысы жоқ ашық тапсырмалар": sorted(issue["number"] for issue in unassigned),
            "Кезеңде ашылған PR": sorted(opened),
            "Кезеңде біріктірілген PR": sorted(merged),
            "GitHub Actions қорытындылары": dict(sorted(run_results.items())),
        },
    }
