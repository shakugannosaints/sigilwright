import {writeFileSync} from 'node:fs';
const collator=new Intl.Collator('zh-CN');
const strings=['','a','A','a1','a10','a2','a-b','a_b','a:b','á','ä','阿','安','边界','法阵','重','阵','😀','𠀀','-1,-2','0,0','1:0','1:00','10','2','[0,-1,2,3]'];
const comparisons=strings.flatMap(a=>strings.map(b=>({a,b,locale:Math.sign(collator.compare(a,b)),utf16:a<b?-1:a>b?1:0})));
const numbers=[0,-0,Number.MIN_VALUE,1e-7,1e-6,1e20,1e21,9007199254740992,Math.PI,1.0000000000000002,-1.7976931348623157e308,1.7976931348623157e308];
const objects=[{b:0,'10':-0,'2':1,'01':1e-7,a:1e21},{'4294967295':3,'4294967294':2,'00':4,'0':0,'-0':1},[1e-6,1e21,{x:-0,y:1e-7}],{'文本':'😀\u2028\n"',n:Math.PI}];
writeFileSync(new URL('./ordering_vectors.json',import.meta.url),JSON.stringify({icu:process.versions.icu,locale:collator.resolvedOptions(),comparisons,numbers:numbers.map(n=>({n,expected:String(n)})),objects:objects.map(value=>({value,expected:JSON.stringify(value)}))},null,2)+'\n');
console.log(`Exported ${comparisons.length} locale/UTF16 pairs`);
