import { normalizeName } from '@core/core/library';
import { createSafeSkillFetch, installResolvedSkill, resolveSkillSource, scanResolvedSkill, searchSkills, type SkillHttpFetch } from '@core/core/skillSources';
import type { SkillScanReport } from '@pcd/protocol';
import type { ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';
import { libraryChanged, libraryPaths, writable } from './library';

export function registerSkills(ctx: ServiceContext, fetch: SkillHttpFetch = createSafeSkillFetch({ env: {} })): void {
  ctx.rpc.register('skills.search', async ({ query }) => {
    if (!query.trim()) throw new RpcFailure('bad_request', 'Enter a skill search term.');
    const { results, errors } = await searchSkills(query.trim(), { fetch, registries: ctx.settings.get().agent.skillRegistries });
    return {
      results: results.map(({ install, registry, name, description, owner, installs, suspicious, url }) => ({
        id: registry + ':' + install,
        name,
        description: description || '',
        registry,
        source: install,
        owner,
        installs,
        suspicious,
        url,
      })),
      errors: errors.map(({ registry }) => ({ registry, message: 'Registry search unavailable.' })),
    };
  });
  ctx.rpc.register('skills.install', async (p) => {
    const paths = libraryPaths(ctx, p.cwd);
    const skill = await resolveSkillSource(p.source, { ...paths, fetch }).catch(() => {
      throw new RpcFailure('bad_request', 'Could not resolve a safe skill source with a valid SKILL.md.');
    });
    const result = scanResolvedSkill(skill);
    const scan: SkillScanReport = {
      verdict: result.verdict,
      findings: result.findings.map(({ severity, rule, file, line }) => ({ severity, rule, file, line })),
    };
    if (skill.registryWarnings.length) scan.findings.push({ severity: 'medium', rule: 'Registry flagged this skill for review.', file: 'SKILL.md' });
    const hash = skill.sha256;
    if (scan.verdict === 'blocked' || (scan.verdict === 'review' && p.allowRisky !== true) || (p.hash && p.hash !== hash)) {
      return { scan, hash };
    }
    const name = p.as ? normalizeName(p.as) : skill.name;
    writable(paths, p.scope, 'skill', name);
    const installed = installResolvedSkill(skill, { paths, scope: p.scope, as: name, scan: result });
    const { items } = libraryChanged(ctx, paths);
    const item = items.find((i) => i.path === installed.file && i.scope === p.scope);
    if (!item) throw new RpcFailure('internal', 'Could not load installed skill.');
    return { item, scan, hash };
  });
}
