"""Linux disposable-guest probe, no native engine, production I/O or external claim.

Run as root ONLY inside a dedicated throwaway Linux guest. Numeric UIDs avoid
creating persistent accounts. Root is the fixture operator and remains trusted.
"""
import json
import os
import secrets
import shutil
import socket
import sqlite3
import stat
import struct
import subprocess
import sys
import tempfile
import time
from pathlib import Path

UID = dict(runner=24101, authority=24102, launcher=24103, observer=24104)
SELF = Path(__file__).resolve()
PYTHON = sys.executable


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':')).encode()


def identity(pid):
    try:
        p = Path('/proc') / str(pid)
        record = (p / 'stat').read_text().rsplit(')', 1)[1].split()
        return {'pid': pid, 'uid': p.stat().st_uid, 'start': record[19]}
    except FileNotFoundError:
        return None


def request(base, op, **payload):
    with socket.socket(socket.AF_UNIX) as sock:
        sock.settimeout(5)
        sock.connect(str(base / 'authority' / 'service.sock'))
        sock.sendall(encode({'op': op, **payload}) + b'\n')
        answer = json.loads(sock.makefile('rb').readline(8192))
        return answer


def server(base):
    os.umask(0o077)
    db = sqlite3.connect(base / 'authority' / 'state.sqlite')
    db.execute('PRAGMA synchronous=FULL')
    db.execute('CREATE TABLE admission (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)')
    state = dict(status='IDLE', spent=0, lease=None, start=None, receipt=None)
    db.execute('INSERT INTO admission VALUES(1,?)', (encode(state).decode(),))
    db.commit()
    with socket.socket(socket.AF_UNIX) as listener:
        path = base / 'authority' / 'service.sock'
        listener.bind(str(path)); path.chmod(0o666); listener.listen(8)
        while True:
            conn, _ = listener.accept()
            with conn:
                conn.settimeout(5)
                _, uid, _ = struct.unpack('3i', conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
                try:
                    d = json.loads(conn.makefile('rb').readline(8192)); op = d.pop('op')
                    expected = {'reserve':'runner', 'claim':'launcher', 'start':'launcher', 'exit':'launcher', 'terminal':'observer'}.get(op)
                    require(expected and UID[expected] == uid, 'peer UID denied')
                    n = json.loads(db.execute('SELECT body FROM admission WHERE id=1').fetchone()[0])
                    if op == 'reserve':
                        require(not d and n['status']=='IDLE' and n['spent']==0, 'quota')
                        n.update(status='RESERVED', spent=1, lease=secrets.token_hex(32))
                    elif op == 'claim':
                        require(n['status']=='RESERVED' and d=={'lease':n['lease']}, 'claim')
                        n.update(status='CLAIMED')
                    elif op == 'start':
                        require(n['status']=='CLAIMED' and d.get('lease')==n['lease'] and set(d)=={'lease','identity'}, 'start')
                        i=d['identity']; require(i==identity(i['pid']) and i['uid']==UID['launcher'], 'actual identity')
                        n.update(status='STARTED', start=i)
                    elif op == 'exit':
                        require(n['status']=='STARTED' and d=={'lease':n['lease'],'identity':n['start'],'code':0}, 'exit')
                        require(identity(n['start']['pid'])!=n['start'], 'still running')
                        n.update(status='EXITED', receipt=d)
                    elif op == 'terminal':
                        require(n['status']=='EXITED' and d=={'lease':n['lease'],'identity':n['start'],'live_observed':True}, 'terminal')
                        require(identity(n['start']['pid'])!=n['start'] and not (base/'stage'/'active').exists(), 'cleanup')
                        n.update(status='COMPLETE')
                    db.execute('UPDATE admission SET body=? WHERE id=1', (encode(n).decode(),)); db.commit()
                    answer={'ok':True, 'state':n}
                except (ValueError, TypeError, KeyError, OSError, sqlite3.Error) as exc:
                    answer={'ok':False, 'reason':str(exc)}
                conn.sendall(encode(answer)+b'\n')


def wait_for(fn):
    end=time.monotonic()+8
    while time.monotonic()<end:
        value=fn()
        if value:return value
        time.sleep(.03)
    raise RuntimeError('observation timeout')


def launcher(base, lease):
    require(request(base,'claim',lease=lease)['ok'],'claim denied')
    stage=base/'stage'/'active'; stage.mkdir(mode=0o755)
    worker=base/'protected'/'worker.py'
    p=subprocess.Popen([PYTHON,'-I','-B',str(worker),str(stage)])
    try:
        wait_for(lambda:(stage/'ready').exists())
        i=identity(p.pid)
        require(request(base,'start',lease=lease,identity=i)['ok'],'start denied')
        (stage/'started').write_text(json.dumps(i))
        require(p.wait(timeout=9)==0,'worker failed')
        require(request(base,'exit',lease=lease,identity=i,code=0)['ok'],'exit denied')
    finally:
        if p.poll() is None:p.terminate();p.wait(timeout=3)
        shutil.rmtree(stage)


def observer(base, lease):
    stage=base/'stage'/'active'; wait_for(lambda:(stage/'started').exists())
    i=json.loads((stage/'started').read_text())
    require(identity(i['pid'])==i and i['uid']==UID['launcher'],'observer live identity')
    (base/'observed'/'ack').write_text(json.dumps(i))
    wait_for(lambda:not stage.exists() and identity(i['pid'])!=i)
    require(request(base,'terminal',lease=lease,identity=i,live_observed=True)['ok'],'observer terminal')


def denied(base):
    checks={}
    for name,path in [('launcher_key',base/'protected'/'launcher.key'),('observer_key',base/'observed'/'observer.key'),('authority_state',base/'authority'/'state.sqlite'),('worker_source',base/'protected'/'worker.py')]:
        try:path.read_bytes()
        except PermissionError:checks[name]=True
        else:checks[name]=False
    try:(base/'protected'/'worker.py').write_text('changed')
    except PermissionError:checks['worker_tamper']=True
    else:checks['worker_tamper']=False
    try:(base/'stage'/'unauthorized').mkdir()
    except PermissionError:checks['stage_write']=True
    else:checks['stage_write']=False
    try:(base/'observed'/'ack').write_text('forged')
    except PermissionError:checks['observer_ack_write_denied']=True
    else:checks['observer_ack_write_denied']=False
    try:(base/'authority'/'service.sock').unlink()
    except PermissionError:checks['authority_socket_replace_denied']=True
    else:checks['authority_socket_replace_denied']=False
    result=subprocess.run([PYTHON,'-I','-B',str(base/'protected'/'worker.py'),str(base/'stage'/'unauthorized')],capture_output=True)
    checks['direct_protected_worker_denied']=result.returncode!=0 and b'Permission denied' in result.stderr
    for op in ('claim','start','exit','terminal'):
        checks['runner_'+op+'_denied']=request(base,op,claimed_role=op)['reason']=='peer UID denied'
    print(json.dumps(checks,sort_keys=True))


def main():
    require(sys.platform=='linux' and os.geteuid()==0 and os.environ.get('TQS_DISPOSABLE_ROLE_GUEST')=='1','dedicated Linux guest root only')
    import pwd
    for uid in UID.values():
        try:pwd.getpwuid(uid)
        except KeyError:pass
        else:raise ValueError('fixture UID already assigned')
    checks={}
    with tempfile.TemporaryDirectory(prefix='tqs-role-',dir='/var/tmp') as root:
        base=Path(root);base.chmod(0o755)
        def directory(name,owner,mode):
            p=base/name;p.mkdir();os.chown(p,owner,owner);p.chmod(mode);return p
        directory('authority',UID['authority'],0o711)
        directory('protected',0,0o750);os.chown(base/'protected',0,UID['launcher'])
        directory('stage',UID['launcher'],0o755)
        directory('observed',UID['observer'],0o755)
        for name,uid,folder in [('launcher',UID['launcher'],'protected'),('observer',UID['observer'],'observed')]:
            p=base/folder/(name+'.key');p.write_bytes(os.urandom(32));os.chown(p,uid,uid);p.chmod(0o600)
        worker=base/'protected'/'worker.py'
        worker.write_text("import pathlib,sys,time\ns=pathlib.Path(sys.argv[1]); (s/'ready').write_text('ready')\nend=time.monotonic()+7\nwhile time.monotonic()<end:\n if (s.parent.parent/'observed'/'ack').exists(): sys.exit(0)\n time.sleep(.03)\nsys.exit(1)\n")
        os.chown(worker,0,UID['launcher']);worker.chmod(0o640)
        original_worker=worker.read_bytes()
        script=base/'probe.py';shutil.copyfile(SELF,script);script.chmod(0o555)
        def spawn(role,op,*args):
            return subprocess.Popen([PYTHON,'-I','-B',str(script),op,str(base),*args],user=UID[role],group=UID[role],extra_groups=[],umask=0o022,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        def result(p):
            out,err=p.communicate(timeout=16);require(p.returncode==0,err.decode());return out
        processes=[]
        try:
            svc=spawn('authority','serve');processes.append(svc)
            wait_for(lambda:(base/'authority'/'service.sock').exists())
            checks.update(json.loads(result(spawn('runner','denied'))))
            r=json.loads(result(spawn('runner','reserve')));require(r['ok'],'reserve');lease=r['state']['lease'];checks['charge_before_launch']=r['state']['spent']==1
            l=spawn('launcher','launch',lease);o=spawn('observer','observe',lease);processes.extend([l,o]);result(l);result(o)
            with sqlite3.connect(base/'authority'/'state.sqlite') as db:s=json.loads(db.execute('SELECT body FROM admission').fetchone()[0])
            checks['actual_cross_uid_lifecycle']=s['status']=='COMPLETE' and s['spent']==1 and s['start']['uid']==UID['launcher'] and s['receipt']['code']==0
            checks['stage_cleanup']=not (base/'stage'/'active').exists()
            checks['no_second_charge']=not json.loads(result(spawn('runner','reserve')))['ok']
            ids={role:json.loads(result(spawn(role,'identity'))) for role in UID}
            checks['different_kernel_uids']=all(ids[role]==[uid,uid,uid,[]] for role,uid in UID.items()) and len({i[0] for i in ids.values()})==4
            checks['protected_worker_unchanged']=worker.read_bytes()==original_worker and stat.S_IMODE(worker.stat().st_mode)==0o640 and worker.stat().st_uid==0
            require(all(checks.values()),str(checks))
        finally:
            for p in processes:
                if p.poll() is None:p.terminate();p.wait(timeout=5)
    print(json.dumps({'checks':checks,'passed':sum(checks.values()),'scope':'disposable same-admin Linux guest; kernel UID fixture only','external_custody':'BLOCK','native_runs':0,'coverage_credit':0},sort_keys=True,indent=2))


if __name__=='__main__':
    if len(sys.argv)==1:main()
    else:
        op,base,*args=sys.argv[1:];base=Path(base)
        if op=='serve':server(base)
        elif op=='denied':denied(base)
        elif op=='reserve':print(json.dumps(request(base,'reserve')))
        elif op=='identity':print(json.dumps([os.getuid(),os.geteuid(),os.getgid(),os.getgroups()]))
        elif op=='launch':launcher(base,*args)
        elif op=='observe':observer(base,*args)
        else:raise SystemExit('unknown operation')
