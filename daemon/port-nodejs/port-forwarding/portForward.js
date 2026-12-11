import net from 'net';
import fs from 'fs';
import dns from 'dns/promises';
import { spawn } from 'child_process';
import { Duplex } from 'stream';
import { Client } from 'ssh2';
import { formatTimestamp } from '@jobscale/timestamp';

const { HOME } = process.env;

const logger = new Proxy(console, {
  get(target, prop) {
    if (prop in target) {
      return (...args) => {
        const timestamp = formatTimestamp();
        target[prop](`[${timestamp}] [TCP PORT]`, ...args);
      };
    }
    return target[prop];
  },
});

const createProxySocket = (host, port, proxyCmd) => {
  const command = proxyCmd.replace(/%h/g, host).replace(/%p/g, port.toString());
  logger.info(`Executing proxy command: ${command}`);
  const [cmd, ...args] = command.split(/\s+/);
  const proxy = spawn(cmd, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  proxy.on('error', e => {
    logger.error('Proxy command error:', e.message);
  });
  proxy.on('exit', (code, signal) => {
    if (code !== null) {
      logger.info(`Proxy process exited with code ${code}`);
    } else {
      logger.info(`Proxy process killed with signal ${signal}`);
    }
  });
  proxy.stderr.on('data', data => {
    logger.error(`Proxy stderr: ${data.toString().trim()}`);
  });
  const duplexStream = new Duplex({
    read() {},
    write(chunk, encoding, callback) {
      if (!proxy.stdin.write(chunk, encoding)) {
        proxy.stdin.once('drain', callback);
      } else {
        callback();
      }
    },
  });
  duplexStream.on('error', e => {
    logger.error('Proxy duplex error:', e.message);
    proxy.kill();
  });
  proxy.stdin.on('error', e => logger.error('Proxy stdin error:', e.message));
  proxy.stdout.on('error', e => logger.error('Proxy stdout error:', e.message));
  proxy.stderr.on('error', e => logger.error('Proxy stderr error:', e.message));
  proxy.stdout.on('data', chunk => {
    if (!duplexStream.push(chunk)) {
      proxy.stdout.pause();
    }
  });
  duplexStream.on('drain', () => {
    proxy.stdout.resume();
  });
  proxy.stdout.on('end', () => {
    duplexStream.push(null);
  });
  duplexStream.on('end', () => {
    proxy.stdin.end();
  });
  return duplexStream;
};

const createClient = () => {
  const conn = new Client();
  conn.on('error', e => {
    logger.error('SSH connection error:', e.message);
    conn.destroy();
    throw e;
  });
  return conn;
};

const portRemote = ({ forwardings, sshConfig }) => {
  const conn = createClient();
  conn.on('ready', () => {
    logger.info('SSH connection established.');
    for (const { listen, bind } of forwardings) {
      conn.forwardIn(listen.addr, listen.port, e => {
        if (e) {
          logger.error('Error setting up port forwarding:', e.message);
          conn.end();
          return;
        }
        logger.info(`Port forwarding setup: ${listen.addr}:${listen.port} Remote -> Local ${bind.addr}:${bind.port}`);
      });
    }
  });
  conn.on('tcp connection', (info, accept, reject) => {
    const forwarding = forwardings.find(
      ({ listen }) => listen.addr === info.destIP && listen.port === info.destPort,
    );
    if (!forwarding) {
      logger.error(`No forwarding target for ${info.destIP}:${info.destPort}`);
      reject();
      return;
    }
    const connection = `${info.srcIP}:${info.srcPort} -> ${forwarding.bind.addr}:${forwarding.bind.port}`;
    logger.info(`TCP connection to ${info.destIP}:${info.destPort} from ${connection}`);
    const stream = accept();
    const target = net.connect(forwarding.bind.port, forwarding.bind.addr);
    stream.on('error', e => {
      logger.error('Stream error:', e.message);
      target.end();
      reject();
    });
    target.on('error', e => {
      logger.error('Local target error:', e.message);
      stream.end();
      reject();
    });
    stream.pipe(target);
    target.pipe(stream);
    stream.on('close', () => target.end());
    target.on('close', () => stream.end());
  });
  return conn.connect(sshConfig);
};

const portLocal = ({ forwardings, sshConfig }) => {
  const conn = createClient();
  const localServers = [];
  conn.on('close', () => {
    for (const server of localServers) {
      if (server.listening) server.close();
    }
  });
  conn.on('ready', () => {
    logger.info('SSH connection established.');
    for (const { listen, bind } of forwardings) {
      const localServer = net.createServer(socket => {
        socket.on('error', e => logger.error('Local client error:', e.message));
        conn.forwardOut(
          socket.remoteAddress ?? '127.0.0.1',
          socket.remotePort ?? 0,
          bind.addr,
          bind.port,
          (error, stream) => {
            if (error) {
              logger.error('Error forwarding local connection:', error.message);
              socket.destroy();
              return;
            }
            stream.on('error', e => {
              logger.error('Forwarded stream error:', e.message);
              socket.end();
            });
            socket.pipe(stream);
            stream.pipe(socket);
            socket.on('close', () => stream.end());
            stream.on('close', () => socket.end());
          },
        );
      });
      localServers.push(localServer);
      localServer.on('error', e => {
        logger.error('Error setting up local listener:', e.message);
        conn.end();
      });
      localServer.listen(listen.port, listen.addr, () => {
        logger.info(`Port forwarding setup: ${listen.addr}:${listen.port} Local -> Remote ${bind.addr}:${bind.port}`);
      });
    }
  });
  return conn.connect(sshConfig);
};

export const portForward = async opts => {
  const { proxyCommand, remote, forwardings, hostConfig } = opts;
  if (remote === undefined) {
    const e = new Error('Missing required option: remote (true for remote forwarding, false for local forwarding)');
    logger.error(e.message);
    throw e;
  }
  for (const { listen, bind } of forwardings) {
    if (!listen.addr) {
      const short = await dns.lookup(listen.host, 4)
      .catch(e => logger.error(e.cause?.message ?? e.message));
      listen.addr = short?.address ?? '127.0.0.1';
    }
    if (!bind.addr) {
      const short = await dns.lookup(bind.host, 4)
      .catch(e => logger.error(e.cause?.message ?? e.message));
      bind.addr = short?.address ?? '127.0.0.1';
    }
  }
  const sshConfig = {
    ...hostConfig,
    privateKey: fs.readFileSync(hostConfig.privateKey.replace('~', HOME)),
    ...proxyCommand && {
      sock: createProxySocket(hostConfig.host, hostConfig.port, proxyCommand),
    },
  };
  return (remote ? portRemote : portLocal)({ forwardings, sshConfig });
};
