import"./index-DbD1Ob-v.js";var e={accentColor:`light-dark(#6E56F7, #9B8AFF)`,basePath:`/vocs-preview`,baseUrl:`https://saikotaa.github.io/vocs-preview`,codeHighlight:{langAlias:{sol:`solidity`,bash:`shellscript`,sh:`shellscript`,shell:`shellscript`,zsh:`shellscript`,md:`markdown`,js:`javascript`,cjs:`javascript`,mjs:`javascript`,rs:`rust`,ts:`typescript`,cts:`typescript`,mts:`typescript`,yml:`yaml`},themes:{light:`github-light`,dark:`github-dark-dimmed`}},colorScheme:`light dark`,description:`A reusable GitHub Action that builds your Vocs docs and deploys a preview for every pull request to GitHub Pages.`,editLink:{text:`Edit on GitHub`,link:`https://github.com/saikotaa/vocs-preview/edit/main/docs/pages/:path`},feedback:!1,head:`_vocs-fn_function anonymous(path
) {
const site = "https://saikotaa.github.io/vocs-preview";
const route = !path || path === '/' ? '/' : path.replace(/\\/$/, '');
const url = route === '/' ? site + '/' : site + route;
return { canonical: url, meta: { ogUrl: url, googleSiteVerification: 'sbcNc8ikfev72VKiEYOW4p9uE0OyQofp7a8YqQItR9k', 'msvalidate.01': '844C45EBBCA5768A3CA2DA1246309477' }, script: [{"type":"module","async":true,"src":"https://static.cloudflareinsights.com/beacon.min.js","data-cf-beacon":"{\\"token\\":\\"3888f61c631f4bd8babc2ab27ea9d942\\"}"}] };
}`,iconUrl:{light:`/vocs-preview/mark-light.svg`,dark:`/vocs-preview/mark-dark.svg`},jsonLd:!0,logoUrl:{light:`/vocs-preview/logo-light.svg`,dark:`/vocs-preview/logo-dark.svg`},ogImageUrl:`https://saikotaa.github.io/vocs-preview/og.png`,renderStrategy:`full-static`,search:{query:{boostDocument:`_vocs-fn_(_id, _term, storedFields) => {
                    const priority = storedFields?.['searchPriority'] ?? 1;
                    const href = storedFields?.['href'];
                    const isDocsPath = href?.startsWith('/docs/');
                    // Treat /docs/ as root for depth calculation (subtract 1)
                    const segments = href ? href.split('/').filter(Boolean).length : 1;
                    const depth = isDocsPath ? Math.max(segments - 1, 1) : segments;
                    const depthBoost = 1 / Math.max(depth, 1);
                    const docsBoost = isDocsPath ? 1.5 : 1;
                    return priority * depthBoost * docsBoost;
                }`,combineWith:`AND`,fuzzy:.2,prefix:!0,boost:{title:4,subtitle:3,text:2,category:1,titles:1}},boostDocument:`_vocs-fn_(_id, _term, storedFields) => {
                    const priority = storedFields?.['searchPriority'] ?? 1;
                    const href = storedFields?.['href'];
                    const isDocsPath = href?.startsWith('/docs/');
                    // Treat /docs/ as root for depth calculation (subtract 1)
                    const segments = href ? href.split('/').filter(Boolean).length : 1;
                    const depth = isDocsPath ? Math.max(segments - 1, 1) : segments;
                    const depthBoost = 1 / Math.max(depth, 1);
                    const docsBoost = isDocsPath ? 1.5 : 1;
                    return priority * depthBoost * docsBoost;
                }`,combineWith:`AND`,fuzzy:.2,prefix:!0,boost:{title:4,subtitle:3,text:2,category:1,titles:1}},sidebar:[{text:`Guide`,items:[{text:`Introduction`,link:`/`},{text:`Getting started`,link:`/getting-started`},{text:`Configuration`,link:`/configuration`},{text:`How it works`,link:`/how-it-works`}]},{text:`Reference`,items:[{text:`FAQ`,link:`/faq`},{text:`Troubleshooting`,link:`/troubleshooting`},{text:`Contributing`,link:`/contributing`},{text:`Changelog`,link:`/changelog`}]}],socials:[{icon:`github`,link:`https://github.com/saikotaa/vocs-preview`}],title:`vocs-preview`,titleTemplate:`%s – vocs-preview`,topNav:[{text:`Getting started`,link:`/getting-started`},{text:`Changelog`,link:`/changelog`},{text:`Marketplace`,link:`https://github.com/marketplace/actions/vocs-pr-preview`},{text:`GitHub`,link:`https://github.com/saikotaa/vocs-preview`}]};export{e as t};