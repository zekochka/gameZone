"""GameZone DORA: --demo (оқу сценарийі) or --api (GitHub deployments).
Install: python -m pip install matplotlib
API: optional GITHUB_TOKEN; set --environment to the actual deployment environment.
"""
import argparse, datetime as dt, json, os, statistics, urllib.request
from pathlib import Path

UTC=dt.timezone.utc
KZ=dt.timezone(dt.timedelta(hours=5))
def parse(s):
    return dt.datetime.fromisoformat(s.replace('Z','+00:00'))
def local(s):
    return dt.datetime.fromisoformat(s).replace(tzinfo=KZ).astimezone(UTC)
def demo():
    # (release time in KZ, lead hours, failed, recovery time in minutes)
    rows=[('2026-11-10T19:00',6,False,None),('2026-11-13T19:00',8,False,None),
          ('2026-11-17T19:00',10,False,None),('2026-11-20T19:00',None,True,90),
          ('2026-11-24T19:00',12,False,None),('2026-11-28T19:00',16,False,None)]
    return [{'at':local(t),'lead':l,'failed':f,'recovery':r} for t,l,f,r in rows]

def github(path, paginated=False):
    token=os.getenv('GITHUB_TOKEN')
    headers={'Accept':'application/vnd.github+json','User-Agent':'GameZone-DORA','X-GitHub-Api-Version':'2022-11-28'}
    if token: headers['Authorization']='Bearer '+token
    url='https://api.github.com'+path; out=[]
    while url:
        with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=30) as r:
            data=json.load(r); links=r.headers.get('Link','')
        if not paginated: return data
        out.extend(data); url=next((v.split(';')[0].strip()[1:-1] for v in links.split(',') if 'rel="next"' in v),None)
    return out

def actual(repo, env, start, end):
    from urllib.parse import urlencode
    base='/repos/'+repo
    deployments=github(base+'/deployments?'+urlencode({'environment':env,'per_page':100}),True)
    rows=[]; unknown=0
    for d in deployments:
        if parse(d['created_at'])>=end: continue
        statuses=github(base+f'/deployments/{d["id"]}/statuses?per_page=100',True)
        events=sorted((parse(s['created_at']),s['state']) for s in statuses if s['state'] in ('success','failure','error'))
        if not events:
            if start<=parse(d['created_at'])<end: unknown+=1
            continue
        # First terminal result defines an attempt; later success is only a recovery proxy.
        at,state=events[0]
        if not start<=at<end: continue
        failed=state!='success'; lead=None; recovery=None
        if not failed:
            c=github(base+'/commits/'+d['sha'])
            lead=(at-parse(c['commit']['committer']['date'])).total_seconds()/3600
            if lead<0: lead=None
        else:
            later=next((t for t,s in events[1:] if s=='success' and t<end),None)
            if later: recovery=(later-at).total_seconds()/60
        rows.append({'at':at,'lead':lead,'failed':failed,'recovery':recovery})
    if unknown: print(f'Nonterminal deployments excluded: {unknown}')
    return sorted(rows,key=lambda r:r['at'])

def metrics(rows,weeks):
    failed=[r for r in rows if r['failed']]; ok=[r for r in rows if not r['failed']]
    lead=[r['lead'] for r in ok if r['lead'] is not None]
    rec=[r['recovery'] for r in failed if r['recovery'] is not None]
    return [len(rows)/weeks,statistics.median(lead) if lead else None,
            100*len(failed)/len(rows) if rows else None,
            statistics.mean(rec) if rec and len(rec)==len(failed) else None]

def chart(vals, mode, out):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    labels=['Deployment Frequency','Lead Time for Changes','Change Failure Rate','MTTR' if mode=='demo' else 'Recovery proxy']
    units=['deployments/week','hours','%','minutes']
    targets=[3,8,10,60]
    fig,axes=plt.subplots(2,2,figsize=(9,5.3))
    for ax,label,unit,v,target in zip(axes.flat,labels,units,vals,targets):
        if v is not None:
            ax.bar(['Result','Target'],[v,target]); ax.set_ylim(0,max(v,target)*1.3+0.01)
            for i,n in enumerate([v,target]): ax.text(i,n,f'{n:.1f}',ha='center',va='bottom')
        else:
            ax.text(.5,.5,'No measured data',transform=ax.transAxes,ha='center'); ax.set_xticks([])
        ax.set_title(label); ax.set_ylabel(unit); ax.spines[['top','right']].set_visible(False)
    fig.suptitle('GameZone DORA | '+('Training scenario' if mode=='demo' else 'GitHub deployments (recovery proxy)'))
    fig.tight_layout(); fig.savefig(out,dpi=160); plt.close(fig)

def main():
    p=argparse.ArgumentParser(); g=p.add_mutually_exclusive_group(); g.add_argument('--demo',action='store_true'); g.add_argument('--api',action='store_true')
    p.add_argument('--repo',default='zekochka/gameZone'); p.add_argument('--environment',default='production')
    p.add_argument('--start',default='2026-11-09'); p.add_argument('--end',default='2026-11-30',help='exclusive local date')
    p.add_argument('--out',default='GameZone_DORA.png'); a=p.parse_args()
    start=local(a.start+'T00:00'); end=local(a.end+'T00:00')
    if end<=start: p.error('end must follow start')
    mode='api' if a.api else 'demo'; rows=actual(a.repo,a.environment,start,end) if a.api else [r for r in demo() if start<=r['at']<end]
    vals=metrics(rows,(end-start).total_seconds()/604800)
    print('Source:', 'GitHub Deployments API' if a.api else 'Training scenario')
    print('Attempts:',len(rows),'Failed:',sum(r['failed'] for r in rows))
    for n,v in zip(['DF/week','LT median hours','CFR %','Recovery proxy min' if a.api else 'MTTR min'],vals): print(n,':',f'{v:.2f}' if v is not None else 'N/A')
    if a.api: print('Recovery proxy: time from failure to success on the same deployment; not a measured service outage. Missing recovery data => N/A. CI runs are not deployments.')
    chart(vals,mode,Path(a.out)); print('Dashboard:',a.out)
if __name__=='__main__': main()
