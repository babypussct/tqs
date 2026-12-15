"""Same-admin V6.0 harmless QA fixture. No native or independent custody claim."""
import base64
import hashlib
import json
import os
import secrets
import shutil
import socket
import sqlite3
import struct
import subprocess
import sys
import tempfile
import threading
from contextlib import closing
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from guest_rollback_anchor_probe import raw, digest, sign, verify, hex64, require, run, VM
from isolated_role_admission_probe import UID, identity, request, wait_for, launcher, denied

SELF = Path(__file__).resolve()
GENESIS = hashlib.sha256(b'tqs-v6-mediated-role-fixture-v1').hexdigest()


def make_keys(folder, name):
    key, pub = folder/(name+'.pem'), folder/(name+'.pub')
    run(['openssl','genrsa','-out',str(key),'2048'],capture_output=True)
    key.chmod(0o600)
    run(['openssl','rsa','-in',str(key),'-pubout','-out',str(pub)],capture_output=True)
    return key,pub


def initial():
    return dict(status='IDLE', spent=0, lease=None, start=None, receipt=None)


def read_local(db):
    return json.loads(db.execute('SELECT body FROM admission WHERE id=1').fetchone()[0])


def receipt(campaign, lease, i):
    return dict(campaign=campaign, lease=lease, identity=i, live_observed=True, cleanup=True)


class HostAnchor:
    def __init__(self, path, campaign, observer_pub):
        self.path, self.campaign, self.observer_pub = path,campaign,observer_pub
        require(not path.exists(),'explicit new fixture only')
        with closing(self.db(True)) as c, c:
            c.execute('CREATE TABLE state (id INTEGER PRIMARY KEY CHECK(id=1), body BLOB NOT NULL)')
            c.execute('INSERT INTO state VALUES(1,?)',(raw(dict(status='IDLE',lease=None,receipt=None)),))
    def db(self, create=False):
        require(create or self.path.is_file(),'host store missing')
        c=sqlite3.connect(self.path if create else self.path.as_uri()+'?mode=rw',uri=not create,timeout=4)
        c.execute('PRAGMA synchronous=FULL');return c
    def state(self):
        with closing(self.db()) as c:return json.loads(c.execute('SELECT body FROM state WHERE id=1').fetchone()[0])
    def apply(self,r):
        require(isinstance(r,dict) and set(r)=={'campaign','op','nonce','payload'} and r['campaign']==self.campaign and hex64(r['nonce']),'request binding')
        with closing(self.db()) as c,c:
            c.execute('BEGIN IMMEDIATE');s=json.loads(c.execute('SELECT body FROM state WHERE id=1').fetchone()[0]);p=r['payload']
            if r['op']=='reserve':
                require(s['status']=='IDLE' and p=={'genesis':GENESIS},'host continuity HOLD')
                s.update(status='RESERVED',lease=secrets.token_hex(32))
            elif r['op']=='claim':
                require(s['status']=='RESERVED' and p=={'lease':s['lease']},'host claim HOLD')
                s.update(status='CLAIMED')
            elif r['op']=='terminal':
                require(s['status']=='CLAIMED' and isinstance(p,dict) and set(p)=={'receipt','signature'},'host terminal HOLD')
                v=p['receipt'];require(isinstance(v,dict) and set(v)=={'campaign','lease','identity','live_observed','cleanup'},'receipt schema')
                i=v['identity'];require(isinstance(i,dict) and set(i)=={'pid','uid','start'} and type(i['pid']) is int and i['pid']>0 and i['uid']==UID['launcher'] and isinstance(i['start'],str) and i['start'].isdigit(),'identity schema')
                require(v==receipt(self.campaign,s['lease'],i) and verify(self.observer_pub,v,p['signature']),'observer receipt rejected')
                s.update(status='COMPLETE',receipt=digest(v))
            else:raise ValueError('unknown op')
            c.execute('UPDATE state SET body=? WHERE id=1',(raw(s),));return s


def exchange(base,campaign,op,payload):
    r=dict(campaign=campaign,op=op,nonce=secrets.token_hex(32),payload=payload)
    print(raw(r).decode(),flush=True)
    line=sys.stdin.readline();require(bool(line),'host channel unavailable')
    e=json.loads(line);require(set(e)=={'message','signature'} and verify(base/'host.pub',e['message'],e['signature']),'host signature')
    m=e['message'];require(set(m)=={'request','ok','state'} and m['request']==digest(r) and type(m['ok']) is bool,'host response binding')
    require(m['ok'],'host HOLD');return m['state']


def serve(base,campaign):
    os.umask(0o077)
    db=sqlite3.connect(base/'authority'/'state.sqlite');db.execute('PRAGMA synchronous=FULL')
    require(db.execute('SELECT count(*) FROM admission').fetchone()[0]==1,'local missing')
    with socket.socket(socket.AF_UNIX) as listener:
        path=base/'authority'/'service.sock';listener.bind(str(path));path.chmod(0o666);listener.listen(8)
        while True:
            conn,_=listener.accept()
            with conn:
                conn.settimeout(10)
                _,uid,_=struct.unpack('3i',conn.getsockopt(socket.SOL_SOCKET,socket.SO_PEERCRED,12))
                try:
                    d=json.loads(conn.makefile('rb').readline(8192));op=d.pop('op')
                    expected={'reserve':'runner','claim':'launcher','start':'launcher','exit':'launcher','terminal':'observer'}.get(op)
                    require(expected and UID[expected]==uid,'peer UID denied');n=read_local(db)
                    if op=='reserve':
                        require(not d and n['status']=='IDLE' and n['spent']==0,'quota')
                        a=exchange(base,campaign,'reserve',{'genesis':GENESIS})
                        require(a['status']=='RESERVED' and hex64(a['lease']),'host grant')
                        n.update(status='RESERVED',spent=1,lease=a['lease'])
                    elif op=='claim':
                        require(n['status']=='RESERVED' and d=={'lease':n['lease']},'claim')
                        a=exchange(base,campaign,'claim',d)
                        require(a==dict(status='CLAIMED',lease=n['lease'],receipt=None),'host claim')
                        n.update(status='CLAIMED')
                    elif op=='start':
                        require(n['status']=='CLAIMED' and d.get('lease')==n['lease'] and set(d)=={'lease','identity'},'start')
                        i=d['identity'];require(i==identity(i['pid']) and i['uid']==UID['launcher'],'actual identity');n.update(status='STARTED',start=i)
                    elif op=='exit':
                        require(n['status']=='STARTED' and d=={'lease':n['lease'],'identity':n['start'],'code':0},'exit')
                        require(identity(n['start']['pid'])!=n['start'],'still running');n.update(status='EXITED',receipt=d)
                    elif op=='terminal':
                        require(n['status']=='EXITED' and set(d)=={'receipt','signature'},'terminal')
                        v=d['receipt'];require(v==receipt(campaign,n['lease'],n['start']),'terminal binding')
                        require(identity(n['start']['pid'])!=n['start'] and not (base/'stage'/'active').exists(),'cleanup')
                        a=exchange(base,campaign,'terminal',d);require(a==dict(status='COMPLETE',lease=n['lease'],receipt=digest(v)),'host terminal')
                        n.update(status='COMPLETE')
                    db.execute('UPDATE admission SET body=? WHERE id=1',(raw(n),));db.commit();answer={'ok':True,'state':n}
                except (ValueError,TypeError,KeyError,OSError,sqlite3.Error) as e:
                    db.rollback();answer={'ok':False,'reason':str(e)}
                try:conn.sendall(raw(answer)+b'\n')
                except BrokenPipeError:pass


def observe(base,campaign,lease):
    stage=base/'stage'/'active';wait_for(lambda:(stage/'started').exists())
    i=json.loads((stage/'started').read_text());require(identity(i['pid'])==i and i['uid']==UID['launcher'],'live observation')
    (base/'observed'/'ack').write_text(json.dumps(i));wait_for(lambda:not stage.exists() and identity(i['pid'])!=i)
    v=receipt(campaign,lease,i)
    require(request(base,'terminal',receipt=v,signature=sign(base/'observed'/'observer.key',v))['ok'],'signed observer terminal')


def guest(mode,campaign,pub64):
    require(sys.platform=='linux' and os.geteuid()==0 and os.environ.get('TQS_DISPOSABLE_ROLE_GUEST')=='1','dedicated guest root only')
    import pwd
    for uid in UID.values():
        try:pwd.getpwuid(uid)
        except KeyError:pass
        else:raise ValueError('fixture UID already assigned')
    with tempfile.TemporaryDirectory(prefix='tqs-mediated-',dir='/var/tmp') as d:
        base=Path(d);base.chmod(0o755)
        def directory(name,uid,gid,mode):
            p=base/name;p.mkdir();os.chown(p,uid,gid);p.chmod(mode);return p
        authority=directory('authority',UID['authority'],UID['authority'],0o711)
        protected=directory('protected',0,UID['launcher'],0o750)
        directory('stage',UID['launcher'],UID['launcher'],0o755)
        observed=directory('observed',UID['observer'],UID['observer'],0o755)
        key,pub=make_keys(observed,'observer');key.rename(observed/'observer.key');os.chown(observed/'observer.key',UID['observer'],UID['observer'])
        (protected/'launcher.key').write_bytes(secrets.token_bytes(32));os.chown(protected/'launcher.key',UID['launcher'],UID['launcher']);(protected/'launcher.key').chmod(0o600)
        (base/'host.pub').write_bytes(base64.b64decode(pub64));(base/'host.pub').chmod(0o444)
        print(raw({'observer_public':base64.b64encode(pub.read_bytes()).decode()}).decode(),flush=True)
        worker=protected/'worker.py';worker.write_text("import pathlib,sys,time\ns=pathlib.Path(sys.argv[1]); (s/'ready').write_text('ready')\nend=time.monotonic()+7\nwhile time.monotonic()<end:\n if (s.parent.parent/'observed'/'ack').exists(): sys.exit(0)\n time.sleep(.03)\nsys.exit(1)\n");os.chown(worker,0,UID['launcher']);worker.chmod(0o640)
        for source in (SELF,SELF.parent/'guest_rollback_anchor_probe.py',SELF.parent/'isolated_role_admission_probe.py'):
            p=base/source.name;shutil.copyfile(source,p);p.chmod(0o555)
        dbpath=authority/'state.sqlite'
        with closing(sqlite3.connect(dbpath)) as c,c:
            c.execute('CREATE TABLE admission (id INTEGER PRIMARY KEY CHECK(id=1), body BLOB NOT NULL)');c.execute('INSERT INTO admission VALUES(1,?)',(raw(initial()),))
        os.chown(dbpath,UID['authority'],UID['authority']);dbpath.chmod(0o600);old=dbpath.read_bytes()
        processes=[]
        def spawn(role,op,*args,channel=False):
            p=subprocess.Popen([sys.executable,'-I','-B',str(base/SELF.name),op,str(base),*args],user=UID[role],group=UID[role],extra_groups=[],stdin=None if channel else subprocess.DEVNULL,stdout=None if channel else subprocess.PIPE,stderr=subprocess.PIPE);processes.append(p);return p
        def output(p):
            out,err=p.communicate(timeout=20);require(p.returncode==0,err.decode());return out
        def start():
            p=spawn('authority','serve',campaign,channel=True);wait_for(lambda:(authority/'service.sock').exists());return p
        def stop(p):
            p.terminate();p.wait(timeout=5);(authority/'service.sock').unlink(missing_ok=True)
        def local():
            with closing(sqlite3.connect(dbpath)) as c:return read_local(c)
        checks={}
        try:
            svc=start();checks.update(json.loads(output(spawn('runner','denied'))))
            r=json.loads(output(spawn('runner','reserve')))
            if mode=='bad_ack':
                checks['unsigned_ack_denied']=not r['ok'] and r['reason']=='host signature';checks['guest_unspent']=local()==initial()
                r=json.loads(output(spawn('runner','reserve')));checks['retry_denied']=not r['ok'] and r['reason']=='host HOLD'
            elif mode=='bad_claim':
                require(r['ok'],'reserve denied');lease=r['state']['lease'];reserved=dbpath.read_bytes()
                r=json.loads(output(spawn('launcher','claim-only',lease)));checks['invalid_claim_ack_denied']=not r['ok'] and r['reason']=='host signature'
                checks['claim_not_committed_locally']=local()['status']=='RESERVED'
                stop(svc);dbpath.write_bytes(reserved);svc=start()
                r=json.loads(output(spawn('launcher','claim-only',lease)));checks['claim_retry_denied']=not r['ok'] and r['reason']=='host HOLD'
                checks['no_child_stage']=not (base/'stage'/'active').exists()
            else:
                require(r['ok'],'reserve denied');lease=r['state']['lease'];checks['host_lease_local_charge']=hex64(lease) and local()['spent']==1
                reserved=dbpath.read_bytes()
                l=spawn('launcher','launch',lease);o=spawn('observer','observe',campaign,lease);output(l);output(o)
                s=local();checks['actual_lifecycle']=s['status']=='COMPLETE' and s['start']['uid']==UID['launcher'];checks['cleanup']=not (base/'stage'/'active').exists();checks['second_local_denied']=not json.loads(output(spawn('runner','reserve')))['ok']
                stop(svc);dbpath.write_bytes(old);checks['guest_rollback_reproduced']=local()==initial();svc=start()
                r=json.loads(output(spawn('runner','reserve')));checks['rollback_host_denied']=not r['ok'] and r['reason']=='host HOLD';checks['rollback_remains_unspent']=local()==initial()
                stop(svc);dbpath.write_bytes(reserved);checks['reserved_rollback_reproduced']=local()['status']=='RESERVED' and local()['lease']==lease;svc=start()
                r=json.loads(output(spawn('launcher','claim-only',lease)));checks['old_lease_claim_denied']=not r['ok'] and r['reason']=='host HOLD'
                checks['old_lease_no_stage']=not (base/'stage'/'active').exists()
            require(all(checks.values()),str(checks));stop(svc)
        finally:
            for p in processes:
                if p.poll() is None:p.terminate();p.wait(timeout=5)
        print(raw({'result':checks}).decode(),flush=True)


def host():
    checks={}
    with tempfile.TemporaryDirectory(prefix='tqs-mediated-host-') as d:
        d=Path(d);key,pub=make_keys(d,'host');pub64=base64.b64encode(pub.read_bytes()).decode()
        guestdir=run(['limactl','shell','--workdir','/tmp',VM,'mktemp','-d','/tmp/tqs-mediated.XXXXXXXX'],capture_output=True,text=True).stdout.strip();require(guestdir.startswith('/tmp/tqs-mediated.'),'fixture staging')
        names=[SELF,SELF.parent/'guest_rollback_anchor_probe.py',SELF.parent/'isolated_role_admission_probe.py']
        try:
            run(['limactl','copy','--backend=scp',*[str(p) for p in names],VM+':'+guestdir+'/'],capture_output=True)
            for mode in ('normal','bad_ack','bad_claim'):
                p=subprocess.Popen(['limactl','shell','--workdir',guestdir,VM,'sudo','-n','env','TQS_DISPOSABLE_ROLE_GUEST=1','python3','-B',SELF.name,'guest',mode,mode,pub64],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,bufsize=1)
                timer=threading.Timer(90,p.kill);timer.daemon=True;timer.start();a=None;result=None;first=True
                try:
                    for line in p.stdout:
                        r=json.loads(line)
                        if 'observer_public' in r:
                            require(a is None,'duplicate enrollment');opub=d/(mode+'.pub');opub.write_bytes(base64.b64decode(r['observer_public'],validate=True));a=HostAnchor(d/(mode+'.sqlite'),mode,opub);continue
                        if 'result' in r:result=r['result'];break
                        require(a is not None,'no enrolled observer')
                        try:s=a.apply(r);m=dict(request=digest(r),ok=True,state=s)
                        except (ValueError,OSError,sqlite3.Error):m=dict(request=digest(r),ok=False,state=None)
                        # Verify guest-supplied unsigned terminal cannot close a live charge.
                        if r['op']=='claim' and m['ok']:
                            fake=receipt(mode,s['lease'],dict(pid=1,uid=UID['launcher'],start='1'))
                            try:a.apply(dict(campaign=mode,op='terminal',nonce=secrets.token_hex(32),payload={'receipt':fake,'signature':'AAAA'}));refused=False
                            except ValueError:refused=True
                            checks[mode+'.forged_terminal_denied']=refused and a.state()['status']=='CLAIMED'
                        sig=sign(key,m)
                        if (mode=='bad_ack' and first) or (mode=='bad_claim' and r['op']=='claim' and m['ok']):
                            require(m['ok'],'commit before bad ack');sig='AAAA'
                        first=False;p.stdin.write(raw(dict(message=m,signature=sig)).decode()+'\n');p.stdin.flush()
                    rc=p.wait(timeout=20);require(rc==0 and result is not None,p.stderr.read());checks.update({mode+'.'+k:v for k,v in result.items()})
                    checks[mode+'.host_durable_state']=a.state()['status']=={'normal':'COMPLETE','bad_ack':'RESERVED','bad_claim':'CLAIMED'}[mode]
                finally:
                    timer.cancel()
                    if p.poll() is None:p.kill();p.wait(timeout=5)
                    for pipe in (p.stdin,p.stdout,p.stderr):pipe.close()
            require(all(checks.values()),str(checks));print(json.dumps(dict(checks=checks,passed=len(checks),scope='same-admin V6.0 harmless fixture only',external_custody='BLOCK',native_runs=0,coverage_credit=0),sort_keys=True,indent=2))
        finally:
            run(['limactl','shell','--workdir','/tmp',VM,'python3','-B','-c','import pathlib,sys; p=pathlib.Path(sys.argv[1]); assert p.parent==pathlib.Path("/tmp") and p.name.startswith("tqs-mediated."); [f.unlink() for f in p.iterdir() if f.name in ("mediated_role_anchor_probe.py","guest_rollback_anchor_probe.py","isolated_role_admission_probe.py")]; p.rmdir()',guestdir],capture_output=True)


if __name__=='__main__':
    if len(sys.argv)==1:host()
    elif sys.argv[1]=='guest':guest(*sys.argv[2:])
    else:
        op,base,*args=sys.argv[1:];base=Path(base)
        if op=='serve':serve(base,*args)
        elif op=='launch':launcher(base,*args)
        elif op=='observe':observe(base,*args)
        elif op=='denied':denied(base)
        elif op=='reserve':print(json.dumps(request(base,'reserve')))
        elif op=='claim-only':print(json.dumps(request(base,'claim',lease=args[0])))
        else:raise SystemExit('fixture only')
