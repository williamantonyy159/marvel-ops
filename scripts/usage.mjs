// Read-only Cloud Monitoring export. Never infer invoice totals or regional prices.
import {writeFile} from 'node:fs/promises';
const project='marvel-ops-4d6c2';
export async function usage(token,end=new Date(),request=fetch){
  if(!token)throw Error('Provide a read-only MONITORING_TOKEN.');
  const start=new Date(+end-7*86400000);
  const report={project,start:start.toISOString(),end:end.toISOString(),counts:{}};
  for(const operation of ['read','write','delete']){
    const url=new URL('https://monitoring.googleapis.com/v3/projects/'+project+'/timeSeries');
    url.searchParams.set('filter','metric.type="firestore.googleapis.com/document/'+operation+'_count" AND resource.type="firestore_instance"');
    url.searchParams.set('interval.startTime',report.start);
    url.searchParams.set('interval.endTime',report.end);
    let count=null;
    for(;;){
      const response=await request(url,{redirect:'error',signal:AbortSignal.timeout(30000),headers:{Authorization:'Bearer '+token}});
      if(!response.ok)throw Error('Cloud Monitoring returned HTTP '+response.status);
      const result=await response.json();
      if(result.executionErrors?.length)throw Error('Incomplete monitoring results');
      for(const series of result.timeSeries||[]){
        for(const p of series.points||[]){
          const n=Number(p.value.int64Value);
          if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid operation count');
          count=(count??0)+n;
        }
      }
      if(!result.nextPageToken)break;
      url.searchParams.set('pageToken',result.nextPageToken);
    }
    report.counts[operation]=count;
  }
  return report;
}
export function estimate(counts,rates){
  const names=['read','write','delete'];
  return names.every(k=>counts[k]!=null&&Number.isFinite(rates[k])&&rates[k]>=0)?
    names.reduce((sum,k)=>sum+counts[k]*rates[k]/100000,0):null;
}
if(import.meta.main){
  const report=await usage(process.env.MONITORING_TOKEN);
  const rates=Object.fromEntries(Object.keys(report.counts).map(k=>[k,Number(process.env[k.toUpperCase()+'_USD_PER_100K'])]));
  report.operationEstimateUSD=estimate(report.counts,rates);
  report.scope='Seven days of document operations across the project, before quotas. Excludes storage, egress, index and backup charges. Null indicates missing samples or pricing.';
  console.log(JSON.stringify(report,null,2));
  if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report),{flag:'wx',mode:0o600});
}
