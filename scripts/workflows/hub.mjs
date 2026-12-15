// Offline contract fixture only. No config discovery, network access or credential storage.
import { validator } from './contract.mjs';

const validateProfiles = validator('hub-profiles');

export function resolveHub(config, alias) {
  if (!config || !alias) return null;
  validateProfiles(config);
  if (!Object.hasOwn(config.profiles,alias)) throw Error('Unknown local Hub profile');
  const {baseUrl,serverId,workspaceId,source,allowHttp,reportRuns} = config.profiles[alias];
  if (baseUrl.split('/').some(part => part === '.' || part === '..')) throw Error('Invalid Hub path');
  const base = new URL(baseUrl);
  const secure = base.protocol === 'https:';
  const local = base.hostname === '127.0.0.1';
  if (!secure && !allowHttp) throw Error('HTTP requires explicit opt-in');
  if (!secure && !local && reportRuns) throw Error('Cannot report over remote HTTP');
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  // The alias can be rebound. Never use it as a persistent identity.
  const scope = JSON.stringify([base.href,serverId,workspaceId,source]);
  return {
    scope, serverId, workspaceId, source,
    discovery: new URL('v1/capabilities',base).href,
    catalog: new URL('v1/assets/',base).href,
    dashboard(engine) {
      if (!['5.2','5.8'].includes(engine)) throw Error('Unsupported engine');
      const url = new URL(base);
      url.searchParams.set('engine',engine);
      return url.href;
    },
    // A capability advertises a route, never grants permission to write.
    negotiate(info) {
      if (info?.apiVersion !== 1 || info.serverId !== serverId ||
          info.workspaceId !== workspaceId || info.source !== source) {
        throw Error('Hub identity or API version mismatch');
      }
      const supports = name => Array.isArray(info.features) && info.features.includes(name);
      return {
        read: supports('catalog.read'),
        stats: supports('stats.read'),
        publish: (secure || local) && supports('catalog.publish'),
        report: (secure || local) && reportRuns === true && supports('runs.ingest')
      };
    }
  };
}
