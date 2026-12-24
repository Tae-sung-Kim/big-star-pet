/** Paths of files that often hold passwords or keys. */
export const SECRET =
  /(^|[\\/:])(\.env(\.(?!example|sample|template)[^\\/]*|[*?[][^\\/]*)?|id_(rsa|ed25519|ecdsa)|[^\\/]*\.(pem|key|p12|pfx)|credentials[^\\/]*\.json|\.aws[\\/]credentials|\.(npmrc|netrc|pgpass|git-credentials))$/i;
