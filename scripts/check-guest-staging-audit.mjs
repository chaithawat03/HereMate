/**
 * Owner-approved HereMate Staging test snapshot renewed on 2026-12-01.
 * The renewal requires zero High or Critical findings within the existing Guest test scope.
 */
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const error=message=>{throw Error('GUEST STAGING AUDIT BLOCKED: '+message);};
const renewedOn='2026-12-01';
const expiresOn='2026-12-30';
const requiredFiles=[
  'App.tsx','app.json','.gitignore','.easignore','eas.json','package.json','package-lock.json',
  'backend/location-runtime/package.json','backend/location-runtime/package-lock.json',
  'src/auth/firebaseGuest.ts','src/auth/GuestAuthGate.tsx',
  'src/auth/googleAccountFlow.ts','src/auth/googleAccountFirebase.ts',
  'src/auth/nativeGoogleSignIn.ts','src/auth/nativeGoogleSignIn.android.ts',
  'src/config/googleStaging.ts','google-services.json',
  'src/location/LocalLocationPanel.tsx','src/location/locationLogic.ts',
  'src/location/gpsLifecycle.ts',
  'src/profile/profileModel.ts','src/profile/firestoreProfile.ts','src/profile/UserProfilePanel.tsx',
  'src/ui/preferencesModel.ts','src/ui/PreferencesProvider.tsx',
  'src/friends/friendModel.ts','src/friends/firestoreFriends.ts','src/friends/FriendsPanel.tsx',
  'src/config/firebaseStaging.ts','src/types/firebase-auth-react-native.d.ts',
  'firebase/firestore.rules','.github/workflows/staging-eas-build.yml',
  'scripts/verify-release.mjs'
].sort();

function verifyGuestPolicy(policy){
  if(policy?.environment!=='staging' ||
     policy?.sourceScope!=='anonymous-guest-google-friends-consent-staging-only' ||
     policy?.approvedOn!=='2026-10-22' ||
     policy?.reapprovedOn!==renewedOn ||
     policy?.expiresOn!==expiresOn ||
     policy?.trackingIssue!=='https://github.com/chaithawat03/HereMate/issues/12' ||
     !Array.isArray(policy.allowed) || policy.allowed.length!==0)
     error('missing explicit owner-approved Guest-only scope, dates or zero-advisory policy');
}

export function verifyGuestSnapshot(policy,root=new URL('../',import.meta.url)){
  verifyGuestPolicy(policy);
  if(Object.keys(policy.sourceHashes||{}).sort().join('|')!==requiredFiles.join('|'))
     error('exact Guest source manifest missing or unexpected');
  for(const path of requiredFiles){
    const body=readFileSync(new URL(path,root));
    const hash=createHash('sha1').update(Buffer.from('blob '+body.byteLength+'\0')).update(body).digest('hex');
    if(policy.sourceHashes[path]!==hash) error('Guest approved snapshot changed: '+path);
  }
}
export function evaluateGuestAudit(report,policy,now,app,eas){
  if(report?.auditReportVersion!==2 || !report.vulnerabilities ||
     typeof report.vulnerabilities!=='object' || Array.isArray(report.vulnerabilities) ||
     !report.metadata?.vulnerabilities || report.error)
    error('npm audit v2 unavailable/invalid');
  verifyGuestPolicy(policy);
  const time=now.getTime();
  if(!Number.isFinite(time)) error('invalid audit date');
  if(time<Date.parse(renewedOn+'T00:00:00.000Z')) error('Guest trial approval not yet effective');
  if(time>Date.parse(expiresOn+'T23:59:59.999Z')) error('Guest trial approval expired');
  const exp=app?.expo;
  const guest=eas?.build?.['android-guest-staging'];
  if(exp?.owner!=='smartyyys-team'||exp?.slug!=='heremate' ||
     exp?.extra?.environment!=='staging' ||
     exp?.android?.package!=='com.chaithawat03.heremate' ||
     eas?.build?.production!==undefined ||
     guest?.android?.buildType!=='apk'||guest?.distribution!=='internal' ||
     guest?.env?.EXPO_PUBLIC_ENVIRONMENT!=='staging'||
     guest?.env?.EXPO_PUBLIC_ENABLE_FIREBASE_GUEST!=='true' ||
     guest?.env?.EXPO_PUBLIC_ENABLE_LOCAL_GPS!=='true' ||
     guest?.env?.EXPO_PUBLIC_ENABLE_M1_PROFILE!=='true' ||
     guest?.env?.EXPO_PUBLIC_ENABLE_M1_FRIENDS!=='true' ||
     guest?.env?.EXPO_PUBLIC_ENABLE_GOOGLE_SIGNIN!=='true' ||
     eas?.build?.['ios-guest-simulator']?.env?.EXPO_PUBLIC_ENABLE_M1_PROFILE!=='true' ||
     eas?.build?.['ios-guest-simulator']?.env?.EXPO_PUBLIC_ENABLE_LOCAL_GPS!=='true' ||
     eas?.build?.['android-preview']?.env?.EXPO_PUBLIC_ENABLE_FIREBASE_GUEST!==undefined ||
     eas?.build?.['android-preview']?.env?.EXPO_PUBLIC_ENABLE_LOCAL_GPS!==undefined ||
     eas?.build?.['android-preview']?.env?.EXPO_PUBLIC_ENABLE_M1_PROFILE!==undefined ||
     eas?.build?.['android-preview']?.env?.EXPO_PUBLIC_ENABLE_M1_FRIENDS!==undefined ||
     eas?.build?.['ios-guest-simulator']?.env?.EXPO_PUBLIC_ENABLE_M1_FRIENDS!==undefined ||
     eas?.build?.['android-preview']?.env?.EXPO_PUBLIC_ENABLE_GOOGLE_SIGNIN!==undefined ||
     eas?.build?.['ios-guest-simulator']?.env?.EXPO_PUBLIC_ENABLE_GOOGLE_SIGNIN!==undefined ||
     !eas?.build?.['ios-guest-simulator']?.ios?.simulator)
      error('Guest build environment or original Demo profile mismatch');
  for(const [name,v] of Object.entries(report.vulnerabilities)){
    if(v?.severity==='critical') error('critical package '+name);
    if(v?.severity==='high') error('HIGH package '+name);
    if(!['info','low','moderate'].includes(v?.severity) || !Array.isArray(v.via))
      error('malformed advisory record for '+name);
    for(const advisory of v.via){
      if(typeof advisory==='string'){
        if(!Object.hasOwn(report.vulnerabilities,advisory)) error('unresolved advisory package '+advisory);
        continue;
      }
      if(advisory?.severity==='critical') error('critical advisory in '+name);
      if(advisory?.severity==='high') error('HIGH advisory in '+name);
      if(!['info','low','moderate'].includes(advisory?.severity)) error('malformed advisory in '+name);
    }
  }
  if(report.metadata.vulnerabilities.high!==0 || report.metadata.vulnerabilities.critical!==0)
      error('npm audit count mismatch');
  return {highAffectedPackages:0,rootAdvisories:[],expiresOn};
}
