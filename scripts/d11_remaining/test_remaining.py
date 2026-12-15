import json
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
import remaining as r
from authority import Denied

OK=dict(ac=True,power='AC',thermal='NORMAL',performance='NORMAL',load=1.5,
        machine=r.MACHINE,free=10**10)


class RemainingTest(unittest.TestCase):
    def setUp(self):
        self.state=r.RemainingState('a'*64)
        self.idx=1

    def save(self,action,**data):
        self.state.apply(dict(action=action,token=r.digest(str(self.idx)),ns=self.state.last+1,**data))

    def observe(self,phase,data=OK):
        with patch.object(r,'observe',return_value=data):
            return r.monitor(self.state,self.save,self.idx,phase)

    def begin(self):
        before=self.observe('BEFORE')
        self.save('START',index=self.idx,attempt=self.state.schedule[self.idx],before=before)
        self.save('PREPARED',manifest=r.prior.STAGE_SHA,proof=r.digest('proof'+str(self.idx)))
        self.observe('PRE_RELEASE',dict(OK,load=6))
        self.save('REGISTERED',registry=r.digest('reg'+str(self.idx)))

    def test_schedule(self):
        for i in range(1,194):
            self.idx=i
            self.begin()
            self.observe('POST_CUTOFF')
            self.save('RESULT',sha=r.digest('result'+str(i)))
            self.observe('POST_CLEANUP')
            self.save('CLEAN')
        self.assertEqual(self.state.phase,'DONE')
        self.assertEqual(len(self.state.tokens),194)
        self.assertEqual([x['attempt'] for x in self.state.rows],r.calibration.schedule()[1:])
        self.assertGreater(self.state.warnings,0)
        with self.assertRaises(Denied):
            self.observe('BEFORE')

    def test_first_charge_forbidden(self):
        before=self.observe('BEFORE')
        with self.assertRaises(Denied):
            self.save('START',index=0,attempt=self.state.schedule[0],before=before)

    def test_classifications(self):
        for kind in ('thermal','performance'):
            self.assertEqual(r.classify('',kind),'UNKNOWN')
            self.assertEqual(r.classify('Note: No '+kind+' warning level has been recorded',kind),'NORMAL')
            self.assertEqual(r.classify(kind+' warning level: 2',kind),'WARNING')
        with patch.object(r,'observe',side_effect=[dict(OK,performance='UNKNOWN'),OK]):
            r.monitor(self.state,self.save,1,'BEFORE')
        self.assertEqual(len(self.state.phase_log),2)

    def test_stop_durable(self):
        with tempfile.TemporaryDirectory() as folder:
            base=Path(folder).resolve()
            for d in ('db','audit','raw'):
                (base/d).mkdir(mode=0o700)
            for f in ('plan','samples','screen','review'):
                r.write_new(base/f,b'fixture')
            store=r.Remaining.provision(base/'db/state',base/'audit/log')
            with self.assertRaises(RuntimeError):
                with store._session() as (state,commit):
                    self.state=state
                    def save(action,**data):
                        commit(action,ns=state.last+1,token='1'*64,**data)
                    self.save=save
                    self.begin()
                    self.observe('POST_CUTOFF',dict(OK,thermal='WARNING'))
            self.assertEqual(store.report()['phase'],'BLOCKED')
            self.assertEqual(store.report()['charged'],2)
            last=json.loads(store.audit.read_text().splitlines()[-2])
            self.assertFalse(last['checks']['thermal'])
            self.assertEqual(last['reading']['thermal'],'WARNING')
            with self.assertRaises(FileExistsError):
                r.Remaining.provision(store.db,store.audit)

    def test_predecessor(self):
        self.assertEqual(len(r.verify_predecessor()),64)
        for key,value in [('PREDECESSOR','0'*64),('ORIGINAL_SOURCES','0'*64)]:
            with patch.object(r,key,value),self.assertRaises((ValueError,Denied)):
                r.verify_predecessor()
