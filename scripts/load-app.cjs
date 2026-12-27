const {readFileSync}=require('node:fs');
module.exports = w => {
  for(const name of ['diagnostics','reads','reports','app']){
    w.eval(readFileSync(__dirname+'/../'+name+'.js','utf8'));
  }
};
