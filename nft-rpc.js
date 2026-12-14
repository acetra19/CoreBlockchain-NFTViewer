/**
 * Gleiche Schnittstelle wie nft-ipc.js, aber über HTTP-JSON-RPC (xcb_call) statt gocore attach.
 * CVM: Selektoren = SHA3-256 (NIST), nicht Keccak. Synchron via curl, wie die IPC-Variante.
 */
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const DEFAULT_URLS = ['https://xcbapi-arch-mainnet.coreblockchain.net/', 'https://xcbapi.coreblockchain.net/'];
function urls() {
  const own = (process.env.CORE_RPC_URL || process.env.CORE_MAINNET_RPC_URL || '').trim();
  return own ? [own].concat(DEFAULT_URLS.filter((u) => u !== own)) : DEFAULT_URLS.slice();
}
function sel(sig) { return crypto.createHash('sha3-256').update(sig).digest('hex').slice(0, 8); }
function uint(n) { return BigInt(n).toString(16).padStart(64, '0'); }

function rpcCall(to, data) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'xcb_call', params: [{ to: String(to).trim().toLowerCase(), data: '0x' + data }, 'latest'] });
  let last = new Error('RPC failed');
  for (const u of urls()) {
    const r = spawnSync('curl', ['-s', '-m', '12', '-X', 'POST', '-H', 'Content-Type: application/json', '--data-binary', '@-', u],
      { input: body, encoding: 'utf8', timeout: 15000, maxBuffer: 4 * 1024 * 1024 });
    try {
      const j = JSON.parse(r.stdout || '');
      if (j.error) { last = new Error(j.error.message || 'RPC error'); if (/revert/i.test(last.message)) throw last; continue; }
      return String(j.result || '0x').slice(2);
    } catch (e) { if (/revert/i.test(e.message)) throw e; last = new Error('RPC unreachable'); }
  }
  throw last;
}
function decodeString(hex) {
  if (!hex || hex.length < 128) return '';
  const off = Number(BigInt('0x' + hex.slice(0, 64))) * 2;
  const len = Number(BigInt('0x' + hex.slice(off, off + 64)));
  return Buffer.from(hex.slice(off + 64, off + 64 + len * 2), 'hex').toString('utf8');
}

function getName(a) { try { return decodeString(rpcCall(a, sel('name()'))); } catch (e) { return ''; } }
function getSymbol(a) { try { return decodeString(rpcCall(a, sel('symbol()'))); } catch (e) { return ''; } }
function getTotalSupply(a) {
  try { const h = rpcCall(a, sel('totalSupply()')); return h ? Number(BigInt('0x' + h.slice(0, 64))) : null; } catch (e) { return null; }
}
function getTokenURI(a, tokenId) {
  try { return decodeString(rpcCall(a, sel('tokenURI(uint256)') + uint(parseInt(tokenId, 10)))); } catch (e) { return 'ERROR:' + e.message; }
}
function batchTokenURIs(a, ids) {
  const results = {};
  ids.forEach((id) => { const u = getTokenURI(a, id); results[id] = u.startsWith('ERROR:') ? null : u; });
  return results;
}

module.exports = { getName, getSymbol, getTotalSupply, getTokenURI, batchTokenURIs };
