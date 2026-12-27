import {cp,mkdir} from 'node:fs/promises';
// Publish only runtime files. Never ship maintenance scripts, tests or backup material.
const assets=['index.html','favicon.svg','config.js','firebaseDb.js','holidays.js','exporter.js',
  'daily.css','planner.css','productivity.css','workspace.css','planner.js','productivity.js',
  'workspace.js','sprint.js','app.js','operations-core.js','operations.js','reads.js','reports.js','diagnostics.js','vendor/xlsx.full.min.js'];
const dest=process.argv[2];
if(!dest)throw new Error('Pass an unused output directory');
await mkdir(dest);
for(const name of assets)await cp(name,dest+'/'+name);
