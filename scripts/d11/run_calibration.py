"""Local one-shot D11 schedule. No implicit provisioning, retry or extension."""
import argparse
import json
import os
from pathlib import Path
import sys
import time

from authority import canonical, digest, private, require
from binding_authority import write_new, sync_dir
import calibration
import host_screen
from native_authority import (BASE, NativeAuthority, admission, host, stable, sources,
                              review, REVIEW)
from native_boot import free_ports

DB = BASE/'db/state'
AUDIT = BASE/'audit/log'
GENESIS = BASE/'genesis'


def prepare(screen):
    review()
    calibration.preflight()
    free_ports()
    result = host_screen.review(screen)
    require(result['feasibility_screen'] and stable([host()]), 'host screen failed')
    require(0 <= time.time() - (screen/'host-samples.json').stat().st_mtime <= 300, 'stale screen')
    BASE.mkdir(mode=0o700)
    for name in ('db','audit','raw'):
        (BASE/name).mkdir(mode=0o700)
    write_new(BASE/'review', REVIEW.read_bytes())
    write_new(BASE/'screen',canonical(result).encode())
    write_new(BASE/'samples',(screen/'host-samples.json').read_bytes())
    write_new(BASE/'plan',(screen/'plan.json').read_bytes())
    store = NativeAuthority.provision(DB,AUDIT)
    write_new(GENESIS,store.genesis.encode())
    sync_dir(BASE)
    sync_dir(BASE.parent)
    return store


def reopen():
    private(BASE,directory=True)
    private(GENESIS)
    return NativeAuthority(DB,AUDIT,GENESIS.read_text())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action',choices=('identity','start','continue','status'))
    parser.add_argument('--screen',type=Path)
    args = parser.parse_args()
    if args.action=='identity':
        print(canonical(dict(proposal=calibration.PROPOSAL, sources=digest(canonical(sources())))))
        return
    if args.action=='start':
        require(args.screen is not None, 'screen path required')
        store = prepare(args.screen)
    else:
        store = reopen()
    summary = store.report()
    print(canonical(summary),flush=True)
    if args.action=='status':
        return
    admission(store)
    require(summary['phase']=='IDLE','not runnable')
    for _ in range(summary['remaining']):
        print(canonical(store.step()),flush=True)
    print(canonical(store.report()),flush=True)


if __name__ == '__main__':
    os.umask(0o077)
    main()
