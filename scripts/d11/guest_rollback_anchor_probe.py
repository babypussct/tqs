"""Fixture only: host anchor outside guest disk; no native, real external or BFT claim.
Run on Mac with the pre-existing isolated Lima guest; archived local protocol is unchanged.
"""
import base64, hashlib, json, os, re, secrets, sqlite3, subprocess, sys, tempfile, threading
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path

VM = 'tqs-custody-qa'
REPO = Path(__file__).resolve().parents[2]
ARCHIVE = REPO/'scratch/evidence/smartai-modular-m3a3-preflight/measurement-p6-separated-admission-20261214'

def raw(v): return json.dumps(v, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()
def digest(v): return hashlib.sha256(raw(v)).hexdigest()
def require(ok, msg):
    if not ok: raise ValueError(msg)
def run(args, **kw): return subprocess.run(args, check=True, timeout=60, **kw)
def hex64(v): return isinstance(v,str) and re.fullmatch(r"[0-9a-f]{64}",v) is not None
def valid_state(s):
    return isinstance(s,dict) and set(s)=={"count","head","pending"} and type(s["count"]) is int and 0<=s["count"]<=2 and hex64(s["head"]) and type(s["pending"]) is bool and (s["count"]>0 or not s["pending"])
def sign(key, message):
    return base64.b64encode(run(['openssl','dgst','-sha256','-sign',str(key)],input=raw(message),capture_output=True).stdout).decode()
def verify(key, message, signature):
    try:
        with tempfile.TemporaryDirectory() as d:
            s=Path(d)/'sig'; s.write_bytes(base64.b64decode(signature,validate=True))
            return subprocess.run(['openssl','dgst','-sha256','-verify',str(key),'-signature',str(s)],input=raw(message),capture_output=True).returncode==0
    except (ValueError, TypeError): return False

class Anchor:
    def __init__(self,path,campaign,genesis):
        self.path,self.campaign,self.genesis=path,campaign,genesis
        require(not path.exists(),'explicit new test anchor only')
        with closing(self.db(create=True)) as c, c:
            c.execute('CREATE TABLE anchor (id INTEGER PRIMARY KEY CHECK(id=1), body BLOB NOT NULL)')
            c.execute('INSERT INTO anchor VALUES(1,?)',(raw(dict(count=0,head=genesis,pending=False)),))
    def db(self,create=False):
        require(create or self.path.is_file(),'anchor missing')
        c=sqlite3.connect(self.path if create else self.path.as_uri()+'?mode=rw',uri=not create,timeout=4)
        c.execute('PRAGMA synchronous=FULL');return c
    def state(self):
        with closing(self.db()) as c:
            return self.read_state(c)
    def read_state(self,c):
        row=c.execute('SELECT body FROM anchor WHERE id=1').fetchone();require(row is not None,'anchor record missing');s=json.loads(row[0]);require(valid_state(s),'anchor state invalid');return s
    def apply(self,r):
        require(isinstance(r,dict) and set(r)=={'campaign','op','count','head','nonce'} and r['campaign']==self.campaign and type(r['count']) is int and 0<=r['count']<=2 and hex64(r['head']) and hex64(r['nonce']),'request binding')
        with closing(self.db()) as c, c:
            c.execute('BEGIN IMMEDIATE'); s=self.read_state(c); n=dict(s)
            if r['op']=='reserve':
                require(not s['pending'] and r['count']==s['count'] and r['head']==s['head'] and s['count']<2,'anchor continuity or cap HOLD')
                n.update(count=s['count']+1,pending=True)
            elif r['op']=='terminal':
                require(s['pending'] and r['count']==s['count'] and r['head']!=s['head'],'terminal continuity HOLD')
                n.update(head=r['head'],pending=False)
            else: raise ValueError('unknown op')
            c.execute('UPDATE anchor SET body=? WHERE id=1',(raw(n),));return n

# This client only receives the public key over the host-established SSH fixture channel.
def exchange(pub,campaign,op,s):
    r=dict(campaign=campaign,op=op,count=s['count'],head=s['head'],nonce=secrets.token_hex(32))
    print(raw(r).decode(),flush=True)
    line=sys.stdin.readline();require(bool(line),'anchor unavailable')
    e=json.loads(line);require(set(e)=={'message','signature'} and verify(pub,e['message'],e['signature']),'anchor signature')
    m=e['message'];require(isinstance(m,dict) and set(m)=={'request','ok','state'} and type(m['ok']) is bool,'anchor envelope')
    require(m['request']==digest(r),'fresh request binding')
    require(m['ok'],'anchor HOLD');require(valid_state(m['state']),'anchor state invalid');return m['state']

def guest(mode,campaign,pub64):
    from protocol import init,state,request,HERE
    with tempfile.TemporaryDirectory(prefix='p6-cross-disk-') as d:
        d=Path(d);pub=d/'public.pem';pub.write_bytes(base64.b64decode(pub64));root=d/'journals';init(root)
        old={role:(root/role/'state.sqlite').read_bytes() for role in ('authority','witness')}
        def rollback():
            for role,b in old.items():(root/role/'state.sqlite').write_bytes(b)
        def reserve():
            s=state(root);a=exchange(pub,campaign,'reserve',s);require(a['pending'] and a['count']==s['count']+1,'anchor charge')
            return request(root,'runner','reserve',s['head'],{'attempt':s['grant']['schedule'][s['count']]})
        def terminal():
            l=subprocess.Popen([sys.executable,'-B',str(HERE/'roles.py'),str(root),'launch'],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
            o=subprocess.Popen([sys.executable,'-B',str(HERE/'roles.py'),str(root),'observe'],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
            try:
                for p in (l,o):
                    _,err=p.communicate(timeout=15);require(p.returncode==0,err.decode())
            finally:
                for p in (l,o):
                    if p.poll() is None:p.terminate();p.wait(timeout=5)
            s=state(root);require(s['state']=='IDLE','actual mock terminal');a=exchange(pub,campaign,'terminal',s);require(a==dict(count=s['count'],head=s['head'],pending=False),'anchor terminal')
        def denied(reason='anchor HOLD'):
            try: reserve()
            except ValueError as e: return str(e)==reason
            return False
        result={}
        if mode in ('lost_ack','unavailable','replay','bad_signature','retry','missing'):
            result['refused']=denied({'lost_ack':'anchor unavailable','unavailable':'anchor unavailable','replay':'fresh request binding','bad_signature':'anchor signature'}.get(mode,'anchor HOLD'));result['local_uncharged']=state(root)['count']==0
        elif mode=='normal':
            reserve();terminal();reserve();terminal();result['two_completed']=state(root)['count']==2;result['cap_refused']=denied()
        else:
            reserve();terminal();rollback();result['both_rolled_back']=state(root)['count']==0
            if mode=='all_rollback':
                print(raw({'fixture_restore_anchor':True}).decode(),flush=True);require(sys.stdin.readline().strip()=='restored','test restore');reserve();result['expected_reissue']=state(root)['count']==1
            elif mode=='bypass':
                result['mediated_refused']=denied();s=state(root);request(root,'runner','reserve',s['head'],{'attempt':'a1'});result['expected_original_api_bypass']=state(root)['count']==1
            else:
                result['reissue_refused']=denied();result['local_uncharged']=state(root)['count']==0
        require(all(result.values()),str(result));print(raw({'result':result}).decode(),flush=True)

def host():
    # Archive's worker and plan identity are exact. No engine path is used.
    sys.path.insert(0,str(ARCHIVE));from protocol import initial,plan_identity
    genesis=initial(dict(campaign='fixture-only',scope='offline-mock',plan=plan_identity(),schedule=['a1','a2'],cap=2))['head']
    with tempfile.TemporaryDirectory(prefix='p6-host-anchor-') as d:
        d=Path(d);key=d/'private.pem';pub=d/'public.pem'
        run(['openssl','genrsa','-out',str(key),'2048'],capture_output=True);key.chmod(0o600)
        run(['openssl','rsa','-in',str(key),'-pubout','-out',str(pub)],capture_output=True)
        pub64=base64.b64encode(pub.read_bytes()).decode()
        # Only test scripts, no host mounts or key material copied to guest.
        guestdir=run(['limactl','shell','--workdir','/tmp',VM,'mktemp','-d','/tmp/tqs-anchor.XXXXXXXX'],capture_output=True,text=True).stdout.strip()
        require(guestdir.startswith('/tmp/tqs-anchor.'),'unexpected guest test directory')
        paths=[Path(__file__),*(ARCHIVE/n for n in ('protocol.py','roles.py','worker.py'))]
        run(['limactl','copy','--backend=scp',*[str(p) for p in paths],VM+':'+guestdir+'/'],capture_output=True)
        checks={};limits={};captured={}
        # Two concurrent attempts with the same durable count/head must charge once.
        concurrent=Anchor(d/'concurrent.sqlite','concurrent',genesis)
        barrier=threading.Barrier(2,timeout=5)
        def competing(_):
            r=dict(campaign=concurrent.campaign,op='reserve',count=0,head=genesis,nonce=secrets.token_hex(32));barrier.wait()
            try: concurrent.apply(r);return True
            except ValueError as e: require(str(e)=='anchor continuity or cap HOLD',str(e));return False
        with ThreadPoolExecutor(max_workers=2) as pool: outcomes=list(pool.map(competing,range(2)))
        checks['concurrent.one_charge']=sum(outcomes)==1
        checks['concurrent.persisted_exact']=concurrent.state()==dict(count=1,head=genesis,pending=True)
        for name,r in (('bad_head',dict(campaign=concurrent.campaign,op='terminal',count=1,head='z'*64,nonce=secrets.token_hex(32))), ('wrong_count',dict(campaign=concurrent.campaign,op='terminal',count=2,head='a'*64,nonce=secrets.token_hex(32)))):
            try: concurrent.apply(r);refused=False
            except ValueError: refused=True
            checks['malformed.'+name]=refused and concurrent.state()==dict(count=1,head=genesis,pending=True)
        def scenario(mode,anchor):
            p=subprocess.Popen(['limactl','shell','--workdir',guestdir,VM,'python3','-B','guest_rollback_anchor_probe.py','guest',mode,anchor.campaign,pub64],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,bufsize=1)
            genesis_bytes=anchor.path.read_bytes() if anchor.path.is_file() else None
            result=None
            watchdog=threading.Timer(60,p.kill);watchdog.daemon=True;watchdog.start()
            try:
                for line in p.stdout:
                    r=json.loads(line)
                    if 'result' in r: result=r['result'];break
                    if r=={'fixture_restore_anchor':True}:
                        require(mode=='all_rollback' and genesis_bytes is not None,'fixture restore denied');anchor.path.write_bytes(genesis_bytes);p.stdin.write('restored\n');p.stdin.flush();continue
                    if mode=='unavailable':p.stdin.close();continue
                    if mode=='replay':
                        envelope=captured[anchor.campaign];require(verify(pub,envelope['message'],envelope['signature']) and envelope['message']['request']!=digest(r),'actual stale signed response');p.stdin.write(raw(envelope).decode()+'\n');p.stdin.flush();continue
                    try: s=anchor.apply(r);message=dict(request=digest(r),ok=True,state=s)
                    except (ValueError,OSError,sqlite3.Error):message=dict(request=digest(r),ok=False,state=None)
                    sig=sign(key,message) if mode!='bad_signature' else base64.b64encode(b'invalid').decode()
                    if mode=='lost_ack':
                        require(message['ok'],'lost acknowledgement must follow commit');captured[anchor.campaign]=dict(message=message,signature=sig);p.stdin.close();continue
                    p.stdin.write(raw(dict(message=message,signature=sig)).decode()+'\n');p.stdin.flush()
                rc=p.wait(timeout=20);require(rc==0 and result is not None,p.stderr.read());return result
            finally:
                watchdog.cancel()
                if p.poll() is None:p.kill();p.wait(timeout=5)
                for pipe in (p.stdin,p.stdout,p.stderr): pipe.close()
        try:
            for mode in ('normal','dual_rollback','lost_ack','unavailable','replay','bad_signature','missing','all_rollback','bypass'):
                a=Anchor(d/(mode+'.sqlite'),mode,genesis)
                if mode=='missing':a.path.unlink()
                if mode=='replay':
                    prior=scenario('lost_ack',a);checks['replay.prior_commit_ack_lost']=all(prior.values()) and a.state()==dict(count=1,head=genesis,pending=True)
                r=scenario(mode,a)
                if mode in ('all_rollback','bypass'):
                    limits[mode]=r;continue
                checks.update({mode+'.'+k:v for k,v in r.items()})
                if mode in ('lost_ack','replay','bad_signature'):
                    checks[mode+'.host_charge_retained']=a.state()['count']==1 and a.state()['pending'];rr=scenario('retry',a);checks.update({mode+'.retry.'+k:v for k,v in rr.items()})
                if mode=='unavailable':checks[mode+'.no_host_charge']=a.state()['count']==0
                if mode=='missing':checks[mode+'.no_reprovision']=not a.path.exists()
                if mode=='dual_rollback':checks[mode+'.host_charge_retained']=a.state()['count']==1 and not a.state()['pending'] and a.state()['head']!=genesis
                if mode=='normal':checks[mode+'.persisted_terminal']=a.state()['count']==2 and not a.state()['pending'] and a.state()['head']!=genesis
            require(all(checks.values()),'checks failed');print(json.dumps(dict(scope='Mac host anchor outside Linux guest journal restore, same administrator',checks=checks,passed=len(checks),expected_limitations=limits,external_custody='BLOCK',native_runs=0,coverage_credit=0),sort_keys=True,indent=2))
        finally:
            # No general deletion command; remove exactly the test-owned files and directory.
            run(['limactl','shell','--workdir','/tmp',VM,'python3','-B','-c','import pathlib,sys; p=pathlib.Path(sys.argv[1]); assert p.parent==pathlib.Path("/tmp") and p.name.startswith("tqs-anchor."); [f.unlink() for f in p.iterdir() if f.is_file() and f.name in ("guest_rollback_anchor_probe.py","protocol.py","roles.py","worker.py")]; p.rmdir()',guestdir],capture_output=True)

if __name__=='__main__':
    if len(sys.argv)>1 and sys.argv[1]=='guest':guest(*sys.argv[2:])
    elif len(sys.argv)==1:host()
    else:raise SystemExit('fixture only')
