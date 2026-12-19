const { join } = require('node:path');
const windows=process.platform==='win32';
const system=process.env.SystemRoot;
const base=windows ? {
  SystemRoot:system, WINDIR:system, COMSPEC:join(system,'System32','cmd.exe'),
  PATH:join(system,'System32')+';'+system, PATHEXT:'.COM;.EXE;.BAT;.CMD',
  USERPROFILE:process.env.USERPROFILE, LOCALAPPDATA:process.env.LOCALAPPDATA,
  APPDATA:process.env.APPDATA, TEMP:process.env.TEMP, TMP:process.env.TMP,
} : { PATH:'/usr/bin:/bin' };
module.exports={windows,base,node:windows?'node.exe':'node'};
