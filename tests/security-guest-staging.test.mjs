import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyGuestSnapshot,evaluateGuestAudit} from '../scripts/check-guest-staging-audit.mjs';
import {verifyM01Snapshot} from '../scripts/check-staging-audit.mjs';

const read=x=>readFileSync(new URL('../'+x,import.meta.url),'utf8');
const policy=JSON.parse(read('security/guest-staging-exception.json'));
const legacy=JSON.parse(read('security/staging-exceptions.json'));
const app=JSON.parse(read('app.json'));
const eas=JSON.parse(read('eas.json'));
const report=()=>({
  auditReportVersion:2,
  vulnerabilities:{glob:{severity:'moderate',via:[]}},
  metadata:{vulnerabilities:{moderate:1,high:0,critical:0}}
});
const evaluate=(r=report(),p=policy,now='2026-12-01T12:00:00Z',a=app,e=eas)=>
  evaluateGuestAudit(r,p,new Date(now),a,e);

test('Guest approval pins the exact mobile and backend dependency snapshots and scope',()=>{
  assert.doesNotThrow(()=>verifyGuestSnapshot(policy));
  assert.equal(policy.sourceScope,'anonymous-guest-google-friends-consent-staging-only');
  assert.equal(policy.reapprovedOn,'2026-12-01');
  assert.equal(policy.expiresOn,'2026-12-30');
  assert.deepEqual(policy.allowed,[]);
  for(const path of ['App.tsx','package-lock.json','backend/location-runtime/package-lock.json']){
    const tampered=structuredClone(policy);
    tampered.sourceHashes[path]='0'.repeat(40);
    assert.throws(()=>verifyGuestSnapshot(tampered),/snapshot changed/);
  }
  const incomplete=structuredClone(policy);
  delete incomplete.sourceHashes['backend/location-runtime/package-lock.json'];
  assert.throws(()=>verifyGuestSnapshot(incomplete),/manifest/);
  assert.throws(()=>verifyGuestSnapshot({...policy,sourceScope:'all-users'}),/scope/);
});

test('old synthetic-only M0.1 manifest remains frozen',()=>{
  assert.equal(legacy.sourceScope,'synthetic-data-only');
  assert.equal(legacy.expiresOn,'2026-11-20');
  assert.throws(()=>verifyM01Snapshot(legacy),/approved source changed/);
});

test('approved Guest snapshots require an audit without High or Critical findings',()=>{
  assert.deepEqual(evaluate(),{highAffectedPackages:0,rootAdvisories:[],expiresOn:'2026-12-30'});
  const high=report();
  high.vulnerabilities.braces={severity:'high',via:[{
    name:'braces',severity:'high',url:'https://github.com/advisories/GHSA-vfj7-8cjw-p6xm'
  }]};
  assert.throws(()=>evaluate(high),/HIGH.*braces/);
  const critical=report();
  critical.vulnerabilities['cross-spawn']={severity:'critical',via:[]};
  assert.throws(()=>evaluate(critical),/critical.*cross-spawn/);
  const inconsistent=report();
  inconsistent.metadata.vulnerabilities.high=1;
  assert.throws(()=>evaluate(inconsistent),/audit count/);
  const conflicting=report();
  conflicting.vulnerabilities.glob.via=[{severity:'high'}];
  assert.throws(()=>evaluate(conflicting),/HIGH advisory.*glob/);
  const unresolved=report();
  unresolved.vulnerabilities.glob.via=['missing-package'];
  assert.throws(()=>evaluate(unresolved),/unresolved.*missing-package/);
});

test('rejects production, guest disabled or unexpected demo profile changes',()=>{
  const prod=structuredClone(eas);prod.build.production={};
  assert.throws(()=>evaluate(report(),policy,undefined,app,prod),/Guest build environment/);
  const disabled=structuredClone(eas);
  disabled.build['android-guest-staging'].env.EXPO_PUBLIC_ENABLE_FIREBASE_GUEST='false';
  assert.throws(()=>evaluate(report(),policy,undefined,app,disabled),/Guest build environment/);
  const demo=structuredClone(eas);
  demo.build['android-preview'].env.EXPO_PUBLIC_ENABLE_GOOGLE_SIGNIN='true';
  assert.throws(()=>evaluate(report(),policy,undefined,app,demo),/Demo profile/);
});

test('approval is bounded and rejects missing audit data or any advisory waiver',()=>{
  assert.doesNotThrow(()=>evaluate(report(),policy,'2026-12-01T00:00:00Z'));
  assert.doesNotThrow(()=>evaluate(report(),policy,'2026-12-30T23:59:59.999Z'));
  assert.throws(()=>evaluate(report(),policy,'2026-11-30T23:59:59.999Z'),/not yet effective/);
  assert.throws(()=>evaluate(report(),policy,'2026-12-31T00:00:00Z'),/expired/);
  assert.throws(()=>evaluate(report(),policy,'invalid'),/invalid.*date/);
  assert.throws(()=>evaluate(report(),{...policy,expiresOn:'2026-12-31'}),/policy/);
  assert.throws(()=>evaluate(report(),{...policy,allowed:[{id:'GHSA-vfj7-8cjw-p6xm',package:'braces'}]}),/policy/);
  assert.throws(()=>evaluate({auditReportVersion:2,vulnerabilities:{}}),/unavailable/);
  assert.throws(()=>evaluate({...report(),vulnerabilities:[]}),/unavailable/);
  assert.throws(()=>evaluate({...report(),vulnerabilities:{bad:{}}}),/malformed/);
});
