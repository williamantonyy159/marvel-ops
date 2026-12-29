const {readFileSync}=require('node:fs');
module.exports = w => {
  for(const name of ['diagnostics','reads','reports']){
    w.eval(readFileSync(__dirname+'/../'+name+'.js','utf8'));
  }
  // Exercise the same compiled React entry as the packaged browser tests.
  const html=readFileSync(__dirname+'/../dist/index.html','utf8');
  const entry=html.match(/<script type="module"[^>]*src="([^"]+)"/)?.[1];
  if(!entry)throw new Error('Build the React frontend before running integration tests');
  w.eval(readFileSync(__dirname+'/../dist/'+entry,'utf8'));
};
