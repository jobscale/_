import fs from 'fs';
import path from 'path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { portForward } from './portForward.js';

const execDir = dirname(fileURLToPath(import.meta.url));

export const remoteForward = async () => {
  const files = {
    config: [
      path.resolve(execDir, 'custom-config-remote.json'),
      path.resolve(execDir, 'config-remote.json'),
    ].find(file => fs.existsSync(file)),
    proxyCommand: path.resolve(execDir, 'proxy-command.txt'),
  };
  const { hostConfig, forwardings } = JSON.parse(fs.readFileSync(files.config, 'utf-8'));
  const proxyCommand = fs.existsSync(files.proxyCommand)
    ? fs.readFileSync(files.proxyCommand, 'utf-8').trim()
    : undefined;

  await portForward({ forwardings, hostConfig, remote: true, proxyCommand });
};
