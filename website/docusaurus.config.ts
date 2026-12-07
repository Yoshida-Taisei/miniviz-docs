import path from 'path';
import {fileURLToPath} from 'node:url';
import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** 公開Docsを正本にし、monorepo内のfrontend copyへbuild結果を依存させない。 */
const minivizPublicDir = path.resolve(__dirname, 'miniviz-public');

/**
 * 本番（miniviz.net/docs）では baseUrl を /docs/ に固定する。
 * Vercel Preview（*.vercel.app 単体デプロイ）ではルート直下に置くため baseUrl は / にする。
 * そうしないと HTML が /docs/assets/... を参照し、プレビューでは CSS が死んで 404 になりやすい。
 */
const vercelEnv = process.env.VERCEL_ENV;
const vercelUrl = process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL.replace(/^https?:\/\//, '')}`
  : undefined;
const isVercelPreview = vercelEnv === 'preview' && Boolean(vercelUrl);

const siteUrl = isVercelPreview ? vercelUrl! : 'https://miniviz.net';
const baseUrl = isVercelPreview ? '/' : '/docs/';

const config: Config = {
  title: 'MiniViz Docs',
  tagline: 'Documentation for MiniViz',
  favicon: 'img/favicon.ico',

  future: {
    v4: true,
  },

  url: siteUrl,
  baseUrl,
  staticDirectories: ['static', 'generated/mcp-static'],

  organizationName: 'miniviz',
  projectName: 'miniviz-docs',

  onBrokenLinks: 'throw',
  onBrokenAnchors: 'warn',

  markdown: {
    hooks: {
      onBrokenMarkdownImages: 'warn',
    },
  },

  plugins: [
    function aiTxtAsStringPlugin() {
      return {
        name: 'ai-txt-asset-source',
        configureWebpack() {
          return {
            resolve: {
              alias: {
                '@miniviz-public': minivizPublicDir,
              },
            },
            module: {
              rules: [
                {
                  test: /\.txt$/i,
                  include: [path.resolve(__dirname, 'src/ai'), minivizPublicDir],
                  type: 'asset/source',
                },
              ],
            },
          };
        },
      };
    },
  ],

  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'ja'],
    localeConfigs: {
      en: {
        htmlLang: 'en',
        label: 'English',
      },
      ja: {
        htmlLang: 'ja',
        label: '日本語',
      },
    },
  },

  presets: [
    [
      'classic',
      {
        docs: {
          path: 'docs',
          routeBasePath: '/',
          sidebarPath: './sidebars.ts',
          editUrl: undefined,
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    image: 'img/og-image.png',
    colorMode: {
      respectPrefersColorScheme: true,
    },
    docs: {
      sidebar: {
        hideable: true,
      },
    },
    navbar: {
      title: 'MiniViz Docs',
      logo: {
        alt: 'MiniViz',
        src: 'img/favicon.ico',
      },
      items: [
        {
          type: 'localeDropdown',
          position: 'right',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Docs',
          items: [
            {
              label: 'Introduction',
              to: '/',
            },
            {
              label: 'Quick start',
              to: '/quickstart',
            },
          ],
        },
        {
          title: 'More',
          items: [
            {
              label: 'MiniViz',
              href: 'https://miniviz.net',
            },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} MiniViz. Built with Docusaurus. This site contains affiliate links, including the Amazon Associates Program.`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
