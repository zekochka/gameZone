"""Жергілікті басшылық дашборды."""
import json
from pathlib import Path

import altair as alt
import pandas as pd
import streamlit as st


data = json.loads(Path(__file__).with_name("data.json").read_text(encoding="utf-8"))
st.set_page_config(page_title=f"{data['name']} · Жоба мәртебесі", layout="wide")
st.markdown("""
<style>
.stApp {background:#f6f8fc;color:#172339}
[data-testid="stSidebar"] {background:#eaf0fa}
[data-testid="stMainBlockContainer"] {max-width:1420px;padding-top:2.4rem}
[data-testid="stMetric"] {background:white;border:1px solid #dce5f1;border-radius:12px;padding:14px 16px}
[data-testid="stMetricValue"] {font-size:1.65rem}
.status {padding:3px 11px;border-radius:18px;font-weight:650;display:inline-block}
.Red {background:#fee5e4;color:#982926}
.Amber {background:#ffecc8;color:#794500}
.Green {background:#ddf4e6;color:#14603a}
</style>
""", unsafe_allow_html=True)


def cash(value):
    return f"{value:,.0f}".replace(",", " ") + " ₸"


def local_date(value):
    return pd.Timestamp(value).strftime("%d.%m.%Y")


def grid(rows, columns):
    st.dataframe(pd.DataFrame(rows, columns=list(columns)).rename(columns=columns),
                 hide_index=True, width="stretch")


def caption(key):
    st.caption(data["sources"][key])


colors = ["#315493", "#5377bc", "#708dc1", "#3a896e", "#d28c4d", "#a35161"]
sections = ["Шолу", "Вехалар", "Жұмыс ағыны", "DORA", "Бюджет", "Тәуекелдер", "Тәуелділіктер", "WSJF"]
st.sidebar.markdown("### Жоба дашборды")
st.sidebar.caption(f"{data['name']} · {data['client']}")
view = st.sidebar.radio("Бөлім", sections)
st.sidebar.caption("Жергілікті деректер · ЛЗ 14")
st.title(data["name"])
st.markdown(f"**{view}**  \n{data['client']} · Есептік кезең {data['period']}")

if view == "Шолу":
    st.markdown(f'<span class="status {data["status"]}">{data["status"]} · ' +
                {"Red": "Қызыл", "Amber": "Сары", "Green": "Жасыл"}[data["status"]] +
                '</span>', unsafe_allow_html=True)
    st.caption("Жоспармен салыстыруға арналған оқу кесіндісі")
    cols = st.columns(3)
    cols[0].metric("WBS бойынша прогресс", f"{data['progress']:.1f}%", border=False)
    cols[1].metric("Жоспарлы аяқталу", local_date(data["base"]))
    cols[2].metric("Модельдік аяқталу", local_date(data["forecast"]), f"+{data['delay']} күн", delta_color="inverse")
    cols = st.columns(3)
    cols[0].metric("Бірінші жыл бюджеті", cash(data["budget_total"]))
    cols[1].metric("06.12-ға дейінгі оқу шығыны", cash(data["spent"]))
    cols[2].metric("Реестрдегі ашық деп алынған тәуекел", data["risk_total"])
    left, right = st.columns([1, 1])
    with left:
        st.subheader("Бизнес мақсаты")
        st.write(data["kpi"])
        st.subheader("Басшылық шешімі")
        st.write(f"Ұсыныс {data['rec']}. {data['why']}")
    with right:
        st.subheader("Мәртебені беру ережесі")
        for entry in data["statuses"].values():
            st.write(entry)
        st.caption("Шарттардың ең жоғарғы тәуекел деңгейі алынады.")
    with st.expander("Есептік негіздер мен тарихи кесінді"):
        st.write(data["estimate"])
        st.write(data["h_source"])
        st.write(data["test"])
        grid([{"b": a, "s": b} for a,b in data["sources"].items()], {"b":"Бөлім", "s":"Дереккөзі"})

elif view == "Вехалар":
    caption("Қамту және вехалар")
    a, b, c = st.columns(3)
    a.metric("WBS бойынша прогресс", f"{data['progress']:.1f}%")
    b.metric(f"P50 · {data['mc']['p50w']} апта", local_date(data["mc"]["p50"]))
    c.metric(f"P85 · {data['mc']['p85w']} апта", local_date(data["mc"]["p85"]))
    st.caption(data["mc"]["note"])
    frame = pd.DataFrame(data["milestones"])
    trail = frame.melt(id_vars=["title"], value_vars=["plan", "forecast"], var_name="type", value_name="date")
    trail["type"] = trail["type"].map({"plan":"Жоспар","forecast":"Модель"})
    time = alt.Chart(frame).mark_rule(strokeWidth=4, color="#aabbd9").encode(
        x=alt.X("plan:T", title="Күн"), x2="forecast:T", y=alt.Y("title:N", sort=frame.title.tolist(), title=None))
    dots = alt.Chart(trail).mark_point(filled=True,size=115).encode(
        x="date:T",y=alt.Y("title:N",sort=frame.title.tolist()),color=alt.Color("type:N",title="Күн түрі",
        scale=alt.Scale(domain=["Жоспар","Модель"],range=["#324f88","#be5235"])),
        tooltip=[alt.Tooltip("title:N",title="Веха"),alt.Tooltip("type:N",title="Түрі"),
                 alt.Tooltip("date:T",title="Күн",format="%d.%m.%Y")])
    st.altair_chart((time + dots).properties(height=220).interactive(), width="stretch")
    grid(data["milestones"],{"title":"Веха","plan":"Жоспар","forecast":"Оқу сценарийі","pct":"Прогресс, %",
         "weight":"WBS, сағ","delta":"Ауытқу, күн","status":"Күйі","check":"Дәлел / алғышарт"})
    st.caption(data["wbs_note"])
    st.caption(data["test"])

elif view == "Жұмыс ағыны":
    caption("Ағын")
    frame = pd.DataFrame(data["cfd"])
    st.subheader("Кумулятивтік ағын (CFD)")
    cols = [k for k in frame.columns if k not in {"Күн","WIP"}]
    selected = st.multiselect("Көрсетілетін күйлер", cols, default=cols)
    if selected:
        melted = frame.melt(id_vars="Күн", value_vars=selected, var_name="Күй", value_name="Карточка")
        chart = alt.Chart(melted).mark_area(interpolate="monotone",opacity=.90).encode(
            x=alt.X("Күн:T",axis=alt.Axis(format="%d.%m")),y=alt.Y("Карточка:Q",stack="zero"),
            color=alt.Color("Күй:N",scale=alt.Scale(domain=cols,range=colors[:len(cols)])),
            tooltip=[alt.Tooltip("Күн:T",format="%d.%m"),"Күй:N","Карточка:Q"])
        st.altair_chart(chart.properties(height=260).interactive(), width="stretch")
    choice=st.selectbox("Спринттерді салыстыру", [r["Көрсеткіш"] for r in data["sprints"]])
    comp=pd.DataFrame(data["sprints"]).melt(id_vars="Көрсеткіш",var_name="Спринт",value_name="Мән")
    comp=comp[comp["Көрсеткіш"]==choice]
    chart=alt.Chart(comp).mark_bar(size=42).encode(x="Спринт:N",y="Мән:Q",
            color=alt.Color("Спринт:N",legend=None,scale=alt.Scale(range=colors[:2])),
            tooltip=["Спринт:N","Мән:Q"]).properties(height=160)
    st.altair_chart(chart, width="stretch")
    st.dataframe(pd.DataFrame(data["sprints"]), hide_index=True, width="stretch")

elif view == "DORA":
    caption("DORA")
    items=data["dora"]["items"]
    for column, item in zip(st.columns(4),items):
        value = "14 сағ 44 мин" if item["actual"]==14+44/60 else f'{item["actual"]:g} {item["unit"]}'
        column.metric(item["title"],value)
        column.caption(item["assessment"])
    grid([{**row,"outcome":"Сәйкес" if row["pass_"] else "Ауытқу",
           "goal":("≥ " if i==0 else "≤ ")+str(row["target"])} for i,row in enumerate(items)],
         {"title":"Көрсеткіш","goal":"Мақсат","unit":"Бірлік","outcome":"Баға","assessment":"Түсіндірме"})
    st.write("Шағын релиздер, staging smoke және қалпына келтіру жаттығуы келесі өлшемге дейін жоспарланады.")

elif view == "Бюджет":
    caption("Қаржы")
    st.write(data["budget_note"])
    a,b,c=st.columns(3)
    a.metric("CAPEX",cash(data["capex"]))
    b.metric("12 айлық OPEX",cash(data["opex"]))
    c.metric("Болжам, CAPEX + 12 ай OPEX",cash(data["eac"]))
    a,b,c=st.columns(3)
    a.metric("06.12-ға дейінгі жоспар",cash(data["cap_plan_to_date"]))
    b.metric("06.12-ға дейінгі оқу шығыны",cash(data["spent"]))
    c.metric("Жоспардан ауытқу",cash(data["variance"]),f"{data['variance_pct']:+.1f}%")
    mode=st.radio("Салыстыру көкжиегі",["06.12-ға дейін","Бірінші жылдың толық бюджеті"],horizontal=True)
    rows=[("Жоспар",data["cap_plan_to_date"]),("Оқу шығыны",data["spent"])] if mode.startswith("06") else [
        ("Жоспар",data["budget_total"]),("Қорытынды болжам",data["eac"])]
    chart=alt.Chart(pd.DataFrame(rows,columns=["Санат","Теңге"])).mark_bar(size=44).encode(
        x=alt.X("Теңге:Q",axis=alt.Axis(format=",.0f")),y=alt.Y("Санат:N",title=None),
        color=alt.Color("Санат:N",legend=None,scale=alt.Scale(range=colors[:2])),
        tooltip=["Санат:N",alt.Tooltip("Теңге:Q",format=",.0f")])
    st.altair_chart(chart.properties(height=125),width="stretch")
    st.caption(f"Үш жылдық жоспарлы TCO {cash(data['tco'])}. Модельдік есептік шығындар мен тікелей төлемдер бөлек жүргізіледі.")

elif view == "Тәуекелдер":
    caption("Тәуекелдер")
    st.write(data["risk_status"])
    left,right=st.columns(2)
    left.metric("Жалпы EMV, сағ",f"{data['emv']:g}")
    right.metric("Реестрдегі тәуекел",data["risk_total"])
    st.write(data["reserve"])
    grid(data["risks"],{"id":"ID","title":"Тәуекел","p":"P, %","impact":"Әсер, сағ","emv":"EMV, сағ",
                        "owner":"Иесі","act":"Әрекет"})
    st.caption("EMV = ықтималдық × қосымша еңбек сағаты. Жоғары мән бірінші көрсетіледі.")

elif view == "Тәуелділіктер":
    caption("Тәуелділіктер")
    filters=st.multiselect("Түрі",["Ішкі","Сыртқы"],default=["Ішкі","Сыртқы"])
    grid([row for row in data["deps"] if row["kind"] in filters],
         {"id":"ID","kind":"Түрі","needed":"Тәуелділік","owner":"Жауапты","due":"Жоспар",
          "status":"Мәртебе","impact":"Аяқталуға әсері / балама"})
    st.info("Сыртқы қабылдауды бекітпей production релизіне рұқсат берілмейді.")

else:
    caption("WSJF")
    st.write("Шкала 1, 2, 3, 5, 8, 13. Кешігу құны — үш салыстырмалы баллдың қосындысы. Тәуелділік жұмыс ретін шектейді.")
    frame=pd.DataFrame(data["portfolio"])
    frame["wsjf"]=frame["wsjf"].round(2)
    chart=alt.Chart(frame).mark_bar(color="#3b639f",cornerRadiusEnd=4).encode(
         x=alt.X("wsjf:Q",title="WSJF"),y=alt.Y("id:N",sort=frame.id.tolist(),title=None),
         tooltip=[alt.Tooltip("title:N",title="Бастама"),alt.Tooltip("wsjf:Q",format=".2f"),
                  alt.Tooltip("depends:N",title="Тәуелділік")])
    st.altair_chart(chart.properties(height=260),width="stretch")
    grid(frame.to_dict("records"),{"rank":"Орын","id":"ID","title":"Бастама","refs":"ЛЗ сілтемесі","bv":"Құндылық",
         "tc":"Шұғылдық","rr":"Тәуекелді азайту","size":"Көлем","cod":"Кешігу құны","wsjf":"WSJF",
         "depends":"Тәуелділік","note":"Баға негізі"})

