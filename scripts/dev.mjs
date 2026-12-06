import {spawn} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';

function localEnv() {
  const env = {...process.env};
  if (!existsSync('.env')) return env;
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!match || match[1] in env) continue;
    const value = match[2].replace(/^(['"])(.*)\1$/, '$2');
    env[match[1]] = value;
  }
  return env;
}

const env = localEnv();
const children=[
  spawn(process.execPath,['server.mjs'],{stdio:'inherit',env}),
  spawn(process.execPath,['node_modules/vite/bin/vite.js'],{stdio:'inherit',env}),
];
let stopping=false;
function stop(code=0){if(stopping)return;stopping=true;for(const child of children)child.kill('SIGTERM');process.exitCode=code;}
for(const child of children){child.on('error',()=>stop(1));child.on('exit',code=>stop(code??0));}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
