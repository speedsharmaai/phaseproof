// The probe: a container on the sealed network tries to get out, and must fail every way.
import { DOOR } from './manifest-types';

export const PROBE_SCRIPT = `t() { n=$1; shift; "$@" >/dev/null 2>&1; r=$?; case $r in 0) echo "$n=open";; 126|127) echo "$n=broken";; *) echo "$n=blocked";; esac; }
t https curl -sS --max-time 5 https://example.com
t dns timeout 5 nslookup example.com
t host curl -sS --max-time 5 "http://host.docker.internal:$1/"
t door sh -c "curl -s --max-time 5 --proxy http://${DOOR}:$2 http://example.com/ | grep -q 'Example Domain' || curl -s -o /dev/null --max-time 5 --proxy http://${DOOR}:$2 https://example.com"
t control curl -s -o /dev/null --max-time 5 "http://${DOOR}:$2/"`;

const WHAT = {
  https: 'an HTTPS request to the internet',
  dns: 'a DNS lookup of an outside name',
  host: "a request to the host machine's own address",
  door: 'a request to the outside by way of the door',
} as const;

export type ProbeResults = Readonly<Record<string, string>>;
export type Probe = { readonly results: ProbeResults; readonly error: string | null };

export const readProbe = (output: string): ProbeResults =>
  Object.fromEntries(
    output.split('\n').flatMap((line) => {
      const match = /^(https|dns|host|door|control)=(open|blocked|broken)$/.exec(line.trim());
      return match ? [[match[1] ?? '', match[2] ?? '']] : [];
    }),
  );

export const probeProblems = ({ results, error }: Probe): readonly string[] => {
  const through = Object.entries(WHAT)
    .filter(([check]) => results[check] === 'open')
    .map(([, what]) => `${what} got through`);
  const unknown = Object.keys(WHAT).filter(
    (check) => results[check] !== 'blocked' && results[check] !== 'open',
  );
  if (unknown.length === 0 && results['control'] === 'open') return through;
  const why = unknown.length
    ? `no clear answer for ${unknown.join(', ')}`
    : 'it could not reach the door';
  const detail = error ? `: ${error}` : '';
  return [...through, `the probe could not run its checks (${why}${detail}), so it proves nothing`];
};
