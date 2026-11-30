"""V2: формирование еженедельного отчёта GameZone."""

import argparse
import json
from pathlib import Path
from time import perf_counter

import requests
from dotenv import load_dotenv

from github_data import SPRINT_1, SPRINT_2, SPRINT_SOURCE, collect_weekly


ROOT = Path(__file__).resolve().parent
REPORTS = ROOT / "reports"
WEEKLY = "weekly_status.md"
SPRINT_FILES = ("weekly_status_sprint1.md", "weekly_status_sprint2.md")
MODEL = "qwen2.5:3b"
OLLAMA = "http://localhost:11434/api/generate"
CONTEXT_SEPARATOR = "\n## ЛЗ 9-дан кейінгі жұмыстар"


def generate_analysis(data, context, instructions):
    prompt = f"Жоба контексті:\n{context}\n\nЕсеп деректері (JSON):\n{json.dumps(data, ensure_ascii=False)}"
    started = perf_counter()
    try:
        response = requests.post(OLLAMA, json={
            "model": MODEL, "system": instructions, "prompt": prompt,
            "stream": False, "options": {"temperature": 0.2, "num_ctx": 8192},
        }, timeout=(5, 300))
        response.raise_for_status()
        result = response.json()
    except (requests.RequestException, ValueError) as error:
        raise RuntimeError(f"Ошибка Ollama. Проверь доступность {MODEL}: {error}") from error
    analysis = result.get("response") if isinstance(result, dict) else None
    if not isinstance(analysis, str) or not analysis.strip() or result.get("done") is not True:
        raise RuntimeError("Ollama не вернула завершённый аналитический отчёт.")
    return analysis.strip(), perf_counter() - started


def report_markdown(data, source, analysis, collection_time, generation_time):
    lines = [
        "# GameZone — апталық есеп", "",
        f"**Есептік кезең:** {data['period']}", f"**Дереккөзі:** {source}", "",
        "## Нақты көрсеткіштер", "", "| Көрсеткіш | Мәні |", "|---|---:|",
    ]
    lines += [f"| {name} | {value} |" for name, value in data["metrics"].items()]
    for name, value in data.get("details", {}).items():
        lines.append(f"| {name} | {json.dumps(value, ensure_ascii=False)} |")
    lines += [
        "", f"Дерек алу уақыты: {collection_time:.3f} с. "
        f"Модель жауабының уақыты: {generation_time:.3f} с.",
        "", f"## ЖИ талдауы ({MODEL})", "", analysis,
    ]
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("real", "demo"), default="real")
    args = parser.parse_args()
    try:
        load_dotenv(ROOT / ".env")
        REPORTS.mkdir(exist_ok=True)
        for filename in (WEEKLY, *SPRINT_FILES):
            (REPORTS / filename).unlink(missing_ok=True)
        context = (ROOT / "weekly_context.md").read_text(encoding="utf-8")
        instructions = (ROOT / "prompt.txt").read_text(encoding="utf-8")

        started = perf_counter()
        if args.mode == "demo":
            inputs = list(zip(SPRINT_FILES, (SPRINT_1, SPRINT_2)))
            context = context.split(CONTEXT_SEPARATOR, maxsplit=1)[0]
            source = SPRINT_SOURCE
        else:
            try:
                inputs = [(WEEKLY, collect_weekly())]
            except requests.RequestException as error:
                raise RuntimeError(f"Ошибка GitHub REST API: {error}") from error
            source = "GitHub REST API"
        collection_time = perf_counter() - started
        print(f"Получение данных ({args.mode}): {collection_time:.3f} с", flush=True)

        reports = {}
        for filename, data in inputs:
            analysis, elapsed = generate_analysis(data, context, instructions)
            reports[filename] = report_markdown(data, source, analysis, collection_time, elapsed)
            print(f"{filename}: генерация {elapsed:.3f} с")
        for filename, markdown in reports.items():
            (REPORTS / filename).write_text(markdown, encoding="utf-8")
    except (OSError, RuntimeError, ValueError) as error:
        parser.exit(1, f"Ошибка: {error}\n")


if __name__ == "__main__":
    main()
