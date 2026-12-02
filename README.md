# pixelnul

![Pixel the cat, in a few pixels](web/public/favicon.svg)

**A pixel canvas, painted live.**

> 🇫🇷 Une toile de pixels collaborative, en direct : choisis une couleur, pose ton pixel. C'est sur [pixelnul.com](https://pixelnul.com).

Pick a colour, click the canvas, and the pixel is there.

It is free. [A coffee on Ko-fi](https://ko-fi.com/pixelnul) helps pay for the server. Thank you!

Everything else (what it does, how to run it, how it works, how it ships) is in the [documentation](docs/README.md).

## Quality

| | |
| --- | --- |
| Eco-design | [![EcoIndex](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fbff.ecoindex.fr%2Fapi%2Fresults%2F%3Furl%3Dhttps%3A%2F%2Fpixelnul.com%2F&query=%24%5B%27latest-result%27%5D.grade&label=EcoIndex&color=brightgreen)](https://bff.ecoindex.fr/redirect/?url=https://pixelnul.com/) [![Website Carbon: A+](https://img.shields.io/badge/Website_Carbon-A%2B-brightgreen)](https://www.websitecarbon.com/website/pixelnul-com/) [![Green hosting](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fapi.thegreenwebfoundation.org%2Fapi%2Fv3%2Fgreencheck%2Fpixelnul.com&query=%24.hosted_by&label=green%20hosting&color=brightgreen)](https://www.thegreenwebfoundation.org/green-web-check/?url=pixelnul.com) |
| Security | [![Mozilla Observatory](https://img.shields.io/mozilla-observatory/grade/pixelnul.com?label=Observatory)](https://developer.mozilla.org/en-US/observatory/analyze?host=pixelnul.com) [![SSL Labs: A+](https://img.shields.io/badge/SSL_Labs-A%2B-brightgreen)](https://www.ssllabs.com/ssltest/analyze.html?d=pixelnul.com) |
| Speed and accessibility | [![Lighthouse: 99, 100, 100, 91](https://img.shields.io/badge/Lighthouse-99_·_100_·_100_·_91-brightgreen)](https://pagespeed.web.dev/analysis?url=https://pixelnul.com/) [![WCAG 2.2 AA: tested with axe](https://img.shields.io/badge/WCAG_2.2_AA-tested_with_axe-brightgreen)](web/e2e/a11y.spec.ts) |
| Code | [![CI](https://img.shields.io/github/actions/workflow/status/LeoPenaguin/pixelnul/ci.yml?branch=main&label=CI)](https://github.com/LeoPenaguin/pixelnul/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/LeoPenaguin/pixelnul?label=release&color=brightgreen)](https://github.com/LeoPenaguin/pixelnul/releases/latest) |

EcoIndex, green hosting, Observatory, CI and release are live. Website Carbon, SSL Labs and Lighthouse (performance, accessibility, best practices, SEO; mobile) offer no badge image, so theirs are the results of 2026-11-29 and the links run the test again. The WCAG badge means axe-core finds no violation on every push (see [3.2](docs/03-development.md#32-tests)), not an audit: the canvas itself is beyond automated tools.

## Licence

The code is public to read, learn from and contribute to, but it is **not open source**: deploying it, hosting a copy or reusing it elsewhere needs the author's permission. The name pixelnul and Pixel the cat are not licensed at all. Details in [LICENSE](LICENSE).
