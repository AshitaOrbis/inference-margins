/* bq-6048 (DESIGN-fill §3, §10 A3): a synthetic direct-fill companion shaped like build-site-data.py's
   build_direct_fill output, and the companion layout release.py writes beside a reviewed release:

     releases/direct-fill/<fill_release_id>/direct-fill.json   the artifact
     releases/direct-fill/<fill_release_id>/manifest.json      its digest, its release and its streams
     releases/direct-fill/<release_id>.FILL                    the companion built last for that release

   Plain .mjs with node builtins only, so the site (vitest), the economics package and the MCP suite (node --test)
   all use this ONE fixture. Every value is synthetic; no live ledger or answer is read. The fill_release_id is derived
   here independently of the producer, from DESIGN-fill A3's formula, so a drift in either side shows. */
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

export const FILL_LABEL='UNREVIEWED (direct fill)';
export const FILL_REVIEW_STATE='unreviewed-direct-fill';
export const FILL_SECTION_TITLE='Unreviewed direct fill (GPT-6.1 Sol, not reviewed)';
export const FILL_REPORT_RUN='run-20260912T002019Z-aaaaaa';   // the promoted report of test/reports-fixture.mjs
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export const digest=bytes=>'sha256:'+sha(bytes);
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
/** Python's json.dumps(value, sort_keys=True, ensure_ascii=False, indent=1) + '\n' for string/number/object values. */
export const encodedPy=value=>JSON.stringify(sorted(value),null,1)+'\n';
export function fillReleaseId(releaseId,fillStreams){
 return 'dfr-'+sha(encodedPy({release_id:releaseId,fill_streams:fillStreams,fill_artifact_version:1})).slice(0,24);
}

function display(atom){
 return {field:atom.field,entity_id:atom.entity_id,quantity_kind:atom.quantity_kind??null,quantity_basis:atom.quantity_basis??null,
  basis:atom.basis??'measured/credibly-reported',central_estimate:atom.central_estimate??null,as_of_window:null,value:atom.value,
  unit:atom.unit??null,scope:atom.scope??'campus',label:FILL_LABEL,claim_nature:atom.claim_nature??'literal-disclosure',
  record_kind:'direct-fill',as_of:atom.as_of??'2026-08-01',source_kind:'secondary-report',observation_kind:atom.observation_kind??null,
  measurement_boundary:atom.measurement_boundary??null,capacity_state:atom.capacity_state??null,phase_id:null,service_boundary_id:null,
  coverage_entity_ids:atom.coverage_entity_ids??null,valid_from:null,valid_to:null,evidence_id:atom.atom_id,
  sources:[{url:atom.url,pub_date:null,snapshot_status:'verified_quote'}]};
}
function atom(slug,o){
 const a={atom_id:o.atom_id,field:o.field,entity_id:slug,phase_id:null,label:FILL_LABEL,review_state:FILL_REVIEW_STATE,
  presented:o.reason==='eligible',reason:o.reason,reason_detail:null,reviewed_evidence_ids:o.reviewed_evidence_ids??[],
  filler_label:'CREDIBLY REPORTED',url:o.url,quote:o.quote,excerpt:o.excerpt,report_run_id:FILL_REPORT_RUN,
  report_path:`runs/${FILL_REPORT_RUN}-answer.md`,source_snapshot_hash:'sha256:'+sha(o.quote),filler:'gpt-6.1-sol',
  filler_effort:'max',fill_run_id:'fill-run-fixture',fill_batch_id:'dfb-0123456789abcdef'};
 a.display=display({...o,entity_id:slug});
 return a;
}
const none={pin:null,pin_class:null,atom_id:null,lat:null,lng:null,precision:null,uncertainty_km:null};
function site(slug,name,nameSource,reviewed,atoms,pin){
 const held=atoms.filter(a=>!a.presented),reasons={};
 for(const a of held)reasons[a.reason]=(reasons[a.reason]??0)+1;
 return {slug,name,name_source:nameSource,fill_name:nameSource==='direct-fill'?name:null,reviewed_record:reviewed,label:FILL_LABEL,
  review_state:FILL_REVIEW_STATE,pin,atoms,counts:{atoms:atoms.length,presented:atoms.length-held.length,not_presented:held.length,not_presented_by_reason:reasons}};
}
/** The atom ids, slugs and keys a reviewed consumer must never carry. */
export const FILL_ATOM_IDS=['dfa-fixture-promoted-tenant','dfa-fixture-promoted-capacity','dfa-fixture-only-name',
 'dfa-fixture-only-coordinates','dfa-fixture-only-capacity'];
export const FILL_MARKERS=[...FILL_ATOM_IDS,'fill-only-fixture','Fill Only Fixture Campus','FillCo Fixture Tenant',FILL_LABEL,FILL_REVIEW_STATE,
 'direct-fill','fill_release_id','fill_streams','dfr-','dfb-','gpt-6.1-sol','report_excerpt','fill_batch_id'];

/** A direct-fill.json for `releaseId`: a fill on the reviewed site `reviewedSlug` (one value presented, one held back
 *  by the reviewed capacity row of the same identity) and a fill-only site with a presented name, coordinate and
 *  capacity, whose coordinate is the one unreviewed pin. */
export function directFillDoc(releaseId,{reviewedSlug='promoted',reviewedCapacityId='ev-promoted-capacity',assessment='2026-09-05',
  contract_digest='sha256:test',fillOnly='fill-only-fixture'}={}){
 const streams={[`sites/${fillOnly}/direct-fill.jsonl`]:digest(fillOnly+' stream'),[`sites/${reviewedSlug}/direct-fill.jsonl`]:digest(reviewedSlug+' stream')};
 const reviewed=site(reviewedSlug,'Promoted campus','reviewed',true,[
  atom(reviewedSlug,{atom_id:FILL_ATOM_IDS[0],field:'tenant',value:{company:'FillCo Fixture Tenant',role:'lessee',confidence:'likely'},
   reason:'eligible',url:'https://example.test/fill/tenant',quote:'FillCo Fixture Tenant signed a lease for the first hall',
   excerpt:'The report says FillCo Fixture Tenant leases the first hall.'}),
  atom(reviewedSlug,{atom_id:FILL_ATOM_IDS[1],field:'power.it_mw',value:{lo:300,mid:300,hi:300},unit:'MW',observation_kind:'point',
   measurement_boundary:'it-input',capacity_state:'installed-commissioned',quantity_kind:'capacity',quantity_basis:'cumulative',
   coverage_entity_ids:[reviewedSlug],central_estimate:'present',reason:'reviewed-row-holds-identity',reviewed_evidence_ids:[reviewedCapacityId],
   url:'https://example.test/fill/capacity',quote:'the campus now runs 300 MW of IT load in its first phase',
   excerpt:'Per the operator the campus runs 300 MW of IT load.'})],{...none,reason:'excluded(reviewed pin)'});
 const coordinates={atom_id:FILL_ATOM_IDS[3],field:'identity.coordinates',value:{lat:41,lng:-101,precision:'campus',geometry_source:'fill'},
  reason:'eligible',url:'https://example.test/fill/location',quote:'the campus sits at 41 degrees north, 101 degrees west',
  excerpt:'The site is located at 41N 101W.'};
 const only=site(fillOnly,'Fill Only Fixture Campus','direct-fill',false,[
  atom(fillOnly,{atom_id:FILL_ATOM_IDS[2],field:'identity.name',value:'Fill Only Fixture Campus',unit:'string',reason:'eligible',
   url:'https://example.test/fill/name',quote:'the Fill Only Fixture Campus opened its gates to tenants',excerpt:'It is called the Fill Only Fixture Campus.'}),
  atom(fillOnly,coordinates),
  atom(fillOnly,{atom_id:FILL_ATOM_IDS[4],field:'power.it_mw',value:{lo:120,mid:120,hi:120},unit:'MW',observation_kind:'point',
   measurement_boundary:'it-input',capacity_state:'installed-commissioned',quantity_kind:'capacity',quantity_basis:'cumulative',
   coverage_entity_ids:[fillOnly],central_estimate:'present',reason:'eligible',url:'https://example.test/fill/capacity-only',
   quote:'the Fill Only Fixture Campus commissioned 120 MW of IT capacity',excerpt:'It commissioned 120 MW of IT capacity.'})],
  {pin:'direct-fill',pin_class:'unreviewed',reason:'eligible',atom_id:FILL_ATOM_IDS[3],lat:41,lng:-101,precision:'campus',uncertainty_km:1});
 const sites=[only,reviewed].sort((a,b)=>a.slug.localeCompare(b.slug));
 const atoms=sites.flatMap(s=>s.atoms),held=atoms.filter(a=>!a.presented),reasons={};
 for(const a of held)reasons[a.reason]=(reasons[a.reason]??0)+1;
 return {artifact:'direct-fill',presentation_version:'dc-map/direct-fill/v1',fill_artifact_version:1,release_id:releaseId,
  fill_release_id:fillReleaseId(releaseId,streams),fill_streams:streams,assessment_as_of:assessment,schema_version:1,
  contract_version:'dc-map/v0.3',contract_digest,label:FILL_LABEL,review_state:FILL_REVIEW_STATE,section_title:FILL_SECTION_TITLE,
  counts:{sites:2,fill_only_sites:1,atoms:atoms.length,presented:atoms.length-held.length,not_presented:held.length,not_presented_by_reason:reasons,pins:1},
  sites,type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'Point',coordinates:[-101,41]},properties:{slug:fillOnly,
   name:'Fill Only Fixture Campus',pin:'direct-fill',pin_class:'unreviewed',label:FILL_LABEL,review_state:FILL_REVIEW_STATE,
   precision:'campus',uncertainty_km:1,atom_id:FILL_ATOM_IDS[3]}}]};
}

/** Write the companion beside the reviewed release, as release.py does; `pointer:false` leaves the .FILL unwritten. */
export function writeFillCompanion(releases,releaseId,doc,{pointer=true}={}){
 const id=doc.fill_release_id,dir=resolve(releases,'direct-fill',id);mkdirSync(dir,{recursive:true});
 const raw=encodedPy(doc);writeFileSync(resolve(dir,'direct-fill.json'),raw);
 const manifest={fill_release_id:id,release_id:doc.release_id,fill_streams:doc.fill_streams,fill_artifact_version:1,
  assessment_as_of:doc.assessment_as_of,artifacts:{'direct-fill.json':digest(raw)}};
 writeFileSync(resolve(dir,'manifest.json'),encodedPy(manifest));
 if(pointer)writeFileSync(resolve(releases,'direct-fill',`${releaseId}.FILL`),id+'\n');
 return {id,dir,manifest,raw};
}
