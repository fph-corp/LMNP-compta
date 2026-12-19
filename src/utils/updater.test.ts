import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GITHUB_REPO,
  compareSemver,
  formatBytes,
  isNewerVersion,
  isPlaceholderRepo,
  pickWindowsInstallerAsset,
  validateGithubDownloadUrl,
  validateGithubRepoSlug,
} from './updater.ts';

describe('validateGithubRepoSlug', () => {
  it('accepte un format owner/repo valide et nettoie les URL GitHub', () => {
    assert.deepEqual(validateGithubRepoSlug('mon-compte/lmnp-studio'), {
      valid: true,
      normalized: 'mon-compte/lmnp-studio',
    });
    assert.deepEqual(
      validateGithubRepoSlug('https://github.com/mon-compte/lmnp-studio.git'),
      {
        valid: true,
        normalized: 'mon-compte/lmnp-studio',
      }
    );
  });

  it('rejette les chemins invalides ou tentatives d’injection', () => {
    assert.equal(validateGithubRepoSlug('').valid, false);
    assert.equal(validateGithubRepoSlug('../evil/repo').valid, false);
    assert.equal(validateGithubRepoSlug('owner/repo;rm').valid, false);
    assert.equal(validateGithubRepoSlug('just-one-word').valid, false);
  });

  it('détecte le dépôt placeholder par défaut', () => {
    assert.equal(isPlaceholderRepo('VOTRE_COMPTE/lmnp-studio'), true);
    assert.equal(isPlaceholderRepo('mon-compte/lmnp-studio'), false);
    assert.equal(isPlaceholderRepo(DEFAULT_GITHUB_REPO), false);
    assert.equal(validateGithubRepoSlug(DEFAULT_GITHUB_REPO).valid, true);
  });
});

describe('validateGithubDownloadUrl', () => {
  it('autorise uniquement HTTPS sur GitHub', () => {
    assert.equal(
      validateGithubDownloadUrl('https://github.com/a/b/releases/download/v1.1.0/LMNP-setup.exe'),
      'https://github.com/a/b/releases/download/v1.1.0/LMNP-setup.exe'
    );
    assert.ok(
      validateGithubDownloadUrl('https://objects.githubusercontent.com/assets/setup.exe')
    );
  });

  it('bloque HTTP, javascript:, data:, et les domaines tiers', () => {
    assert.equal(validateGithubDownloadUrl('http://github.com/a/b/setup.exe'), null);
    assert.equal(validateGithubDownloadUrl('javascript:alert(1)'), null);
    assert.equal(validateGithubDownloadUrl('https://evil.example.com/setup.exe'), null);
    assert.equal(validateGithubDownloadUrl('https://user:pass@github.com/a/b'), null);
  });
});

describe('semver comparison', () => {
  it('compare correctement les versions majeures, mineures, patch et multi-chiffres', () => {
    assert.equal(compareSemver('1.0.0', '1.0.0'), 0);
    assert.equal(isNewerVersion('v1.1.0', '1.0.0'), true);
    assert.equal(isNewerVersion('1.10.0', '1.2.0'), true);
    assert.equal(isNewerVersion('1.0.0', '1.0.1'), false);
    assert.equal(isNewerVersion('1.2.0-beta.1', '1.2.0'), false);
    assert.equal(isNewerVersion('1.2.0', '1.2.0-beta.1'), true);
  });
});

describe('pickWindowsInstallerAsset & formatBytes', () => {
  it('privilégie le setup .exe NSIS par rapport au .msi', () => {
    const picked = pickWindowsInstallerAsset(
      [
        {
          name: 'LMNP_Studio_1.1.0_x64.msi',
          browser_download_url: 'https://github.com/a/b/releases/download/v1.1.0/LMNP_Studio_1.1.0_x64.msi',
          size: 5200000,
        },
        {
          name: 'LMNP_Studio_1.1.0_x64-setup.exe',
          browser_download_url: 'https://github.com/a/b/releases/download/v1.1.0/LMNP_Studio_1.1.0_x64-setup.exe',
          size: 4100000,
        },
      ],
      'https://github.com/a/b/releases/latest'
    );
    assert.equal(picked.assetName, 'LMNP_Studio_1.1.0_x64-setup.exe');
    assert.equal(formatBytes(4100000), '3,9 Mo');
  });
});
