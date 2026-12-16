// One service per workspace (live Nashik, simulated Nashik, simulated Mumbai), sharing accounts and the audit log.
import { createService } from './service.mjs';
import { WORKSPACES, simRegion, liveRegion, CITIES } from './regions.mjs';
import { buildDataset } from './dataset.mjs';

// datasets: { nashik: { chemistCsv, hospitalCsv, meta } } for live workspaces.
// storeFor(ns): returns the store for a namespace; accounts, audit and the signing secret must be shared across namespaces.
export function createPlatform({ storeFor, datasets = {}, now = () => Date.now(), log = console, ...opts }) {
  const services = {};
  const available = [];
  for (const ws of WORKSPACES) {
    let region;
    if (ws.kind === 'sim') region = simRegion(ws.city);
    else {
      const src = datasets[ws.city];
      if (!src) continue;
      try {
        region = liveRegion(ws.city, buildDataset({ ...src, wardIds: CITIES[ws.city].wards.map(w => w.id) }), now);
      } catch (err) {
        log.error(`Live dataset for ${ws.city} could not be loaded`, err);
        continue;
      }
    }
    services[ws.id] = createService({ ...opts, log, store: storeFor(ws.ns), region, workspace: ws });
    available.push({
      id: ws.id, kind: ws.kind, city: ws.city, cityLabel: CITIES[ws.city].label, label: ws.label,
      wards: CITIES[ws.city].wards.length, units: CITIES[ws.city].units, body: CITIES[ws.city].body,
      ...(ws.kind === 'live' ? { status: region.dataset.status || 'live', endDate: region.dataset.endDate } : {})
    });
  }
  const main = services['sim-mumbai'];
  return {
    isPlatform: true,
    services, workspaces: available,
    forWorkspace: id => services[id] || null,
    auth: main.auth, audit: main.audit,
    listUsers: main.listUsers, createUser: main.createUser, deleteUser: main.deleteUser, setPassword: main.setPassword, auditLog: main.auditLog
  };
}

// Wraps a single service (tests, older callers) so it looks like a platform with one workspace.
export function asPlatform(svc) {
  if (svc.isPlatform) return svc;
  const ws = { id: svc.workspace.id || 'default', kind: svc.workspace.kind, city: svc.workspace.city, cityLabel: svc.workspace.cityLabel, label: svc.workspace.label };
  return {
    isPlatform: true, single: true,
    services: { [ws.id]: svc }, workspaces: [ws],
    forWorkspace: id => (!id || id === ws.id ? svc : null),
    auth: svc.auth, audit: svc.audit,
    listUsers: svc.listUsers, createUser: svc.createUser, deleteUser: svc.deleteUser, setPassword: svc.setPassword, auditLog: svc.auditLog
  };
}
