"""No game launches. Exercise the native ledger policy against temporary journals."""
import hashlib
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from authority import Denied, canonical, digest
import native_authority as a
import native_game
from binding_authority import write_new

STATE = dict(load=1.5, ac=True, cool=True, free=10**10, machine=['arm64','test','test'])


def events(index, item):
    token = digest(str(index))
    start = 10*index+1
    def event(n,action,**data):
        return dict(action=action, ns=start+n, token=token, **data)
    return [event(0,'START',index=index,attempt=item,before=STATE),
            event(1,'PREPARED',manifest=a.STAGE_SHA,proof=digest('stage'+token)),
            event(2,'REGISTERED',registry=digest('reg'+token)),
            event(3,'RESULT',sha=digest('raw'+token)),
            event(4,'CLEAN',hosts=[STATE]*3)]


class LedgerTest(unittest.TestCase):
    def test_cap_and_order(self):
        state = a.State()
        for i,row in enumerate(state.schedule):
            for event in events(i,row):
                state.apply(event)
        self.assertEqual((state.phase,len(state.rows)),('DONE',194))
        with self.assertRaises(Denied):
            state.apply(events(194,state.schedule[0])[0])

    def test_stops(self):
        for change in (dict(load=5),dict(ac=False),dict(cool=False),dict(free=0)):
            self.assertFalse(a.stable([STATE,dict(STATE,**change)]))
        for mutation in (dict(index=1),dict(token=''),dict(ns=0),dict(attempt={})):
            state=a.State()
            with self.assertRaises(Denied):
                state.apply(dict(events(0,state.schedule[0])[0],**mutation))

    def test_interrupted_charges_do_not_reissue(self):
        for cut in range(1,5):
            with tempfile.TemporaryDirectory() as folder:
                base=Path(folder).resolve()
                for name in ('db','audit','raw'):
                    (base/name).mkdir(mode=0o700)
                for name in ('screen','samples','plan','review'):
                    write_new(base/name,b'fixture')
                store=a.NativeAuthority.provision(base/'db/state',base/'audit/log')
                with store._session() as (state,commit):
                    for event in events(0,state.schedule[0])[:cut]:
                        commit(**event)
                for _ in range(2):
                    result=store.report()
                    self.assertEqual((result['phase'],result['charged'],result['completed']),('BLOCKED',1,0))
                with self.assertRaises(Denied):
                    store.step()

    def test_review_drift(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(a,'REVIEW',Path(folder)/'review'):
            receipt=dict(proposal=a.calibration.PROPOSAL,scope='local-natural-194',
                         sources=digest(canonical(a.sources())),decision='NO-GO',reviewer='fixture',assessment='test')
            for change in ({},dict(decision='GO',sources='0'*64),dict(decision='GO',scope='other')):
                a.REVIEW.write_text(json.dumps(dict(receipt,**change)))
                with self.assertRaises(Denied):
                    a.review()

    def test_client_boundaries(self):
        path=a.calibration.EVIDENCE.parent.parent/'smartai-modular-m3a2-preflight'/a.native_room.CLIENT.split('/')[-1]
        client=native_game.program(path.read_bytes())
        self.assertEqual(hashlib.sha256(client).hexdigest(),native_game.PROGRAM_SHA)
        markers=[b"fs.writeSync(1, 'L')", b'await login(30', b"fs.writeSync(1, 'R')",
                 b'notify(host.socket, "StartGame")',b'b.wait("GameOver"', b"fs.writeSync(1, 'C')"]
        positions=[client.index(x) for x in markers]
        self.assertEqual(positions,sorted(positions))
        self.assertNotIn(b'await delay(120)',client)
