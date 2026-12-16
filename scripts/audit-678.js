/* Audit lecture seule V5-6.78 — charge utile Node, appelée par Audit-V5-6.78.ps1 */
const fs = require("fs");
const path = require("path");

const PROJ = process.env.AUDIT_PROJECT || process.cwd();
const OUT = process.env.AUDIT_OUT || PROJ;

/* Chaîne de connexion : variable d'environnement, sinon .env.local du projet. */
let CS = process.env.AUDIT_CS || "";
if (!CS) {
  try {
    const env = fs.readFileSync(path.join(PROJ, ".env.local"), "utf8");
    const ligne = env.match(/^\s*DATABASE_URL\s*=\s*(.+)$/m);
    if (ligne) CS = ligne[1].trim().replace(/^["']|["']$/g, "");
  } catch (e) { /* .env.local absent : l'erreur ci-dessous le dira */ }
}

function need(mod) {
  try { return require(mod); } catch (e) {
    console.error("Dépendance Node absente : " + mod + " — exécutez le script depuis la racine du projet (node_modules requis).");
    process.exit(3);
  }
}
const { Client } = need("pg");
const zlib = require("zlib");

/* Schéma de référence : socle 0000 + 28 migrations (0029 = journal des migrations),
   compresse en gzip+base64.
   Ne contient que des noms (tables, contraintes explicites, colonnes NOT NULL) :
   aucune donnee metier, aucun secret. */
const REF_B64 =
  "H4sIAAAAAAACA+19bY/cOJLmX0kUDrCNLSfK3p7dacNu4DBY3B1uMQfc7n7q8QosiZlJl1JKU1LZ5fHcbz/wPSIYpJTVnv3UX+zKeIKMYDBI8TX415tpXHQrb97dTGPby93d3d3d7h92b/+4O6ujFrMah2l3HodZDLOcdi+7cZh3d3dvf77dfRoXPYh+18kJML+63d2LSe60bMdhmvWiZrnf/Wk8X4QWahqH3bTo3b/9r//x5//+7//xf//l33Yv27Efh0FOt7tW3ffS5tf2ctrJWYvhKLWBOnlQgzISdsOoz6JXk3Ssf/qf//Kn/327C7ns/vx//n335//41399tXu3U8Mkh8nmKna92D1KPZkszuKTXLTcyXknlq87LYfxfBZHOe1vbm9mcd/L6ebdrzeiFZ08q7Z5kkJPN7c3oj0p+SjPcpjtz2EYl6FNvz83Yp7l0ImhlfR382mZZnVQrbOTg+Wgx74H6eWj6BfIcRK9+CyaWYr2JDUi+h8XPR61nPyvz4v6ZqWeLzMkTXKaUq5TexrHvpFfL3KYZCBilnnp1NhIrUeNSZOcZzUcMXEWDyGfWUwP4c/F1llzEU+gkMsUS/LlpGZ5PwrdWcI0qeMQOZEtK4ZsT6Lv5XCUjRxmrSSi2R+9mFwxO6H6p+Y4it78wtaWj14wMMtBnFWv0p9PjeiM/KCjJ3ZqasdlmBu99JD5uAjdKTFYK+EkAQKks9RO35M6fGu+SPnQXHrHkSiglnop9KCGY+Q6y/Oo1bdYomHEhhrGRYtBiQYbOpFNVUJCO54vclZZ+qM4S0Q4i2mW+gmSgF9GmpbT0s+E9KjkF0Ma58zpEgk4XSIGpxtnPX4SJ+JN3ukaLc9q6JzLAUe8iCfT+BD8+UhM8/nYtMs0j+dY5M/HplePstHjePa/L714ktoU+KD6wPR5kVOw2+cjrDb7K5bm87GZx4tqgQkDycLGTM20aHFqWtMH3NzemL5Vdz69sV/IWY+9bC5Sn9UESeb/qT3Js2hSR+1ophcwtT43/XhMpIMabFPrxnYJpvDQOJ+kbtTQjmejCyjXNIvDwf5vfZ10bqAF+NqzbXKyVXRQQyhPBk62T/70RcrO926ohhCkZnnmiU2vhgeCfLOW8V0r7roD0TsJoGh56UXq811f9vH2ph2HWQtlPpM37379683Dzbub1pRHHc1f3/HH5Ht7ku3D7uXLaRZ6nppx2L3fyaEzf716ZdrHzTvy/Wk6McupsQlv/na7WYLpBefTy/tZq/PLXtzL/tWr3S+7u5IYy3K9mGkW8zLtPuzE8LR7KbQWT7++6LQ4zC/evZvl1/l290K0s3qU6Xfbj5Ps/O+Pr0oauayJSpeo0oWqpDo+n8uDfIrpDzH94Tv8rn8P7qu6178Ep32puqRb4m0Sb+zhzd+HkppADFASZFhWEY41votlPo3aqmgdEOoHGZvI6D66NeWQgKQdyq6sHhzqfPeDFqNeGq1AHdHAKHI3iZkoWhbl+kLZNfdPVlhmDiQKcDeBebMo6BirkoBnFAQh4yNByfgoS2R81CIr48zYPlMDfXGRtrf17e7VbtS7ly872SpnmZ2adsM474al71/txNDtIihmBIIWW1GhManNR6LWqWwqgvm8NpP6Jq0WVj2re6Kbfs2pnGjvP+ze3v38z2/+8HarwibZb1WW7Q+x5W2P2MrLHPvA290LLT/JdmZ7xarKXB9Z9GWqNEC8dydK0cWJBiiP5rCpp6B6JCfc0MQYL/NN+3nCr+u1iPTUiT1P+FWdS1b3sa95pvDl/qzm+ZmGh6mxAsUujipQ6PGIoNrXBww2t1QkYH/G9wcKW684KGv9s1ARZdZDpoPUWnbNPDZXFrOUulxqUn1QFVhhUEi1itJse1MVJfbnVBEQtqGKgKzrqwiICrOEbaIS98ZBAhSFqgBkWqsCspq0pRpIkmdUBRW6biMq82o7UZHQVjTzdXtN31stRb17DJZInFepyqlYVy0sr2ypw8D7jMqLYtYbUZRydQuKQtZdIwq52ieiEGjpmF1tcI3WVOsDvPgthAM6s8BVGNChrDcN4rAyGyofi9g2TsFC3CpK9/oXsnhSk+PTXCEl2KnSyLAIkOAKMet+TOuEH1wR78JCoIvh7C5rioYFtWusHtJst3qUstEcUcI15ohCMnPE7GrNjmxSpGkgmMq2ZpzY97F1+clfJNMZK4XZ2a6DGy2F2a/KcbSihpjNytqH3Zu7V35i6hV9/8t2TSta1jRMmO9E7uVh1LJxnJEFdT7EwJ63t+OI+vS3VDX8IuAClvwuQoG+kRrlY1W/9XXAXDPoejS/WluMvmtaRKV1RE/2fBs/RjH7eXyQA5NdVTe4S7KqIGS+VkskCJkS5Xqp9ARk/4bLJWBbCm23fLZ89iD/M8Y9SNx6J4mkXT3+QcLM9mmQZLdSK5I8bxNYrxET9zNWP7tYZJ7uOm9y4hk3cPnXfMCWcUvlO2NcX+tOwHp1u/yvrmeX/fog12V/9QjXZQ8t6zKqfWTpDv3vX9kf/ZWlFq59Zqm/0MrZ4JlU2tUbEZlQ5FA0e+RbS8xpYXPSspXqMjfDWMkxMTXLoD4vsuS6tiz1oQfdcFRDTnlUaLo2LZNZpS8MSZz9tgxEnHbQdi5tzWAujTwL1dNklkgNQtwFHH/Y0kkC9mesBrLC+MzLXXrayf9uz+hYff1pHahs4msCX+PZaj0uyH5tVxdIWN/ULQmBPbs9DVGQAHp2y1azNMg+2RfkVTZu2lCs2jYtt19jWn5blLMsuye6Zbec2xAt7IaidsSpdmsOT5Q1smi9nGtbZux+2W/eLNu0U5Z9Bn7bHtmmPap6TT9ng2rj7tT2wm7cl9qwKXX9jlR2JBFQbDuMxxNBUbJEDUyUftQaJiO40vgZidv7gFzUioPk0q7rEXKBsYryrIv9Q71qbi9Cz6pVFzHMzSDOMhMAGOpacurVXMYZvPoRCZVyxQckZJt08XkUFQFnZNdqFLBeWZdQSFQNZlesP1492MEnjvUOvrRPyBS2sEm4YYxQ2iGk1VvYG1yrYnZXsLgliFPigYX7XZ4w/r4W+3eZJV67Avv3XHfdvtqar7HyK6tQ83Ce/rppm9DtST1y2ob81rfOouSLVmehn5q4bkpHFDFPwlkeQ8S8oyVSHlVLoOsE0SbibO8StIaITurmaZrAW/SVipwHNXTU8n0/usENcBYtOwVO8Zpl9F7o6aQugKjue3MVIdyEKFQVVt4o8DzVX16kVmOHzwF62v/bvfjPv/yl++tPf3v98u7XN69//vj9za93r99+fPXfQnuvKeVyeZ5am7z5cVTdJvNs82miCTipwDo2FgGOKxRH5owUTzKtJ3h6XU5MsNKIsBjcnEg1rTQsfCUnOQ5qXMh98mZHCoSz3Nz0Cpowrc83ItDxMc0xb34f1zTd1s5KFrtIbWxCztwGajpxGyjvzVf37tWaUp79x+gVBwVZReLzylWNzIhJVj54vD7USWkxV5pVdkXse6TE5gVui+XNLMugARmstupc/MoouCh1y8mALWW+TRmtiVzrA6LVotOY61Ck0R2EudGU2td5xL9DJokCGfK2F4U29jrWau+dlNzUq6bsC31qVUR90ANz3zbogXmX6mu9DbiLj98f5GVuNhnBJWhwglVVvRiqp8+s6EzkNmbqgAb5pRFP4tTMQh/lbKYboS+kkOkTfwJfFJJnQ/grnWJRm3ARsKQSizu9KopxqZ6h3ZbbYZflvlfTCW7GlC6IUS1XR0qZXpVhEs18yxiJ5h/LskkC5N4uY6Wjzm203j9TEbGpZBqvN5Z4xCV66DxaL8IDiYMezww58P7yYRc5uPqPB2a2+GSuUieeGnP79ytsKYn4/sPun6pSI+sz5RdKn8hmCaOqQWR9ngbMKNRwg8/hosUnIeB51mmutcio2cqos6IUf7S2Pclu6WH30I0DmFeZW8/1zgKcYmT6i6115i5jD8v5XmoyKEaQrTq/DgTpps9989OruoIgwTPV9H21cY0Jejei27txd1VVIP9zVRnrLbzu4Z5xU+8eZZtuyvaMpOdiO8h06q5nRs18B5kfbuXyK/XlOHTDWleOua9caSeiorok0+J6e1HVVeUqpxVQpIq14iPmK0uPBUWlcZbFakIBNNbURMxX7hBgQcVROhYRhuhrh3pw5tEGOLOKDfKgIf5YQmF4w6VoQIrVo3KsyNo+Jivxiq1MVqCJ+GHl4bAna2J9sganulb4qq8xkq9rGaxY4ByMgA0+Yk5y4kv5Ze+wpz7hlfx1R0ZiGGVtlsWujKaf5ZnPwSC17osNkLPNQ2GKZ7koFlmZxxREptnMZnMjkbnVUf7rPmLbw3dxuejxcU1113YA7/a+w4nZZCAn5TmWcUJyk7gc123hg/5sbu6e/7lNPYjLFQ4Zr6vM3gis6czdC7xG6fziXp71uto+9NRmrT3/c5UO4nKdQ8ZbVLahsfDNuKITe250MH+zHwdRnLou2/VONeTRy2kah6acVWSodbE0Glh5UEQ5N4+LMhFR5SzL4gmKPEIZl8v6DRcS1Ayc+3THC9NXmC25uzuBEqEvd7m/pIJX2gcVed0wlwpjL6GU67d8A2V7VZPrJzTzSgVlMeaqH3yGf+1zjxUui6tIKKqfBcP7br7avSx9GzP+BvKvfoVzcYFirBXO+lflpQTpbkDZXrnAaCcm69Lq5e+3YP4u55uuvfrC3ndhOiPuksuGj3R+s2X9Okv5DsuGiyukbDjsZKTYu9447iAuK07XpHQNSVYvOxEPjUAlVKxRLMQWfSv2wSE46wsNmPeqJQYiptaTEylXzNmokBRJ1IoiwUUrIlHChqTbrsBKcyJSr2tURFT0A5Jp8QNFClWfH1ILXDNBpIJqM0Qq54opIhUDDYLyrFkkRZpd89DEeaWDQhHX+CcU+BvcE4g/jdNcPpWJRULeLVUBxMCKADkW+zpio7GTvBHGTq70ayRO8IbmSFJc3ySpSFh4mnnNAmXVNylbt0sMlbza6CPntS0+iVhp7knCdW09CYAmSbnVWnnaMLumAaad79/Q/Ng4MLwvciFgtjlhvlUGsytOrUGcbJJybTJNY2pvKB3iv76IWBzUFmdcK6yL+Z0nrrdMn2rql2OWzhBp20NCaXDx73DfOWRHmcrTpxSYfPveLz7YkXJoLmKaxFE2ZndAs9UMxK1UMMj2uqoFImK9QB1LHhijsqMNSKse2npEOvokDUnS4M3KcntOQlfNEURda40gABgjZFW2BYlK/93F4bm19Af59PoXG6T+JSFHZUnyEMYn8JU36zPBSWuaZ7GFrSl/m7Ct+iasKTakEZ50DinpvYLurMCpVD8HhFd+tBzgvQ1XwfkBGSst6Vc+44HVcuUiSvlFKXCE/dS/Fr3tREqSvYHKB6+dXFR7K1WW1RMnMJa4VA3Zowmx7Bctl0d6klh+le2CD+uP958kqIJOtr3Q8EA/MEYmrXFSKhVSVtC968MqKBcN419MszArMoiqxTxrcRFH+do89rNFVyfwWbq+fJRaHZTR9iD6SfrbPM8w8cdXNRW9mGfpGJ4OMpeLfr17/fPHv/70t+bxD82v4vW3u9c/Nx//4S9/2U+f+3TFqKYGEw0d+nuuhk9T9pSKC6M3Pn5k66V5rzfkTJvYprO81kqUPVFSO9Log8zAvtGuRSWCv7oIG4Z54aRY6Ez82nHHVbV/XIXkurEVc5V2L0l4/RBZ/w9vf3r7xz/ebdEhD6rPuEauAXWRPOc1V4FP1vy+sv9DV/YZC2+9xFyrnG2PJ9gF90e57V4zp+nqFWdOR+qPKMfiIDiPJ0kXH7JIkmurDmwMyfWjpzaaQEUNG2xgsw42s2QSm7jcHvOXoa6s8nYcDkqfcXzlwzJBwhc1nzotvnAdZK7A+t0RVuvKaiwnJK7JHsrVkkupBfnhpGwJ78PJ0dIuVF0hCaa4TtbK1JSvofXwQZwo8+qTOz2B3oFakeZTlaeVnCjQAvIc19oD+MreKz2fbLQScrMAAL982L148/Pd3eu7N6/v3rx4985QfbcN2N5/2L14++bu7vWbt6//MbJlbWFqUppmEoPcqGm8jXk5jQPVFn3bMKf7uP0T9xHMGN9/2P10x6mMObHajFdsaq9XbZzEjOvXFWPWG+5qxizdvL3QOYebr4FndfE7ZlsLPBPzXYk6w2Zc+ZT4XLd/TXyWtDlVZvsxjVkOcasqcWs+poZYLapk+WXC5Pj2E9TJoZXwVg2gxvvvQAs1hpyaxNnY922fq0h4VesZn8xOTaXLUkTZDU93bVBVPnrTkFmZeZGm1eoCL4GaBj2rFj6RNZqgay2eq5knsppx6J9WixCEr3zhC0UAtPDFwq9TEn/ns2lQNvVPS0ER1CQKUqofGqz2D512ZrlvmHBWNJJHQyAqtSfVAxcW3dLP21Rx2T1Tl40TkdITH5w+q5OOXJ1y5VcG+qVHU1djw5YSbnk8pCh0w3MWRbmrz1oUpa4ETC5K3DLkLApdCfBdFAo+vsUeoig0ukgx+2LvkL+WCy5Iq8NBtUs/P8H7rID6/sPuH5O/Mw/vJt5KE6yo8F/78WAKUPiAbFT/YJ6rp52ZyXBWh6fmUWgl4CbNWYpp0WAdslfTLAcbijIRTY/vjqYnmgtN+gQ2hPQiG7ugDrIXc3tKfVe94E715xX7B3xWGI1WPys1jX7DZ4VTZfWzUtNlSzgMPV5GtLARzrxsCYzHaby20MEojA7krPVlTgw8mbOt73SiQnmvEAWSXCcKRefYKKsYo6PYPTthfMfsM92utH3A3F5ZzL6ijqGuvknd+NTX2MqJvfbjDWSy3+66yXxRu5WcN33PvsnfHIRmWyP7JjeElShp9nJWZ9n06qzmZpLtOHQkNh3HYJZRYlCHHH7/YffPb1EcNqouSLStU/gmV59CpDJKwXNKHvBNFlrMt1qIpjBygjHv4whmcZukzVkNyyypYTMYDnMoZsMloSWpXHITU5Wn9xV9N74bnX0KyLvR9c0QRmvvu4+iVx1fS7nOqaLy/Fbrym/B/r4h90M35OhNkI03bmilmIdZVmYxRBBKseU9JCoyXGcL6475KiUVSVOsBsqmIjP/DTmvOq+Wl160kuyRj49S9+LSmP+16siBlgze6IqFZMYpd1xXBHRrCmmvL5scOvNqxe6X3TQLbZZU55rg6kewJuc09p3UYcXYNLFpuZ9mNS+zDNQNgt9cL/lHzFg4fdbnLFWttkQU1vJxfIBdv/x6UfrKbwFWem2RilU6a08oz2Kj2vCQU/ZMEzVB5dmmjW82kQebVl5ryp9q4t5p+nhrouz8een7m3e/3uBtyH0YGon55pZitrnZ814EsPoRWi/uZZ+TneMxdNeAudydkSz9pOSjq7h9J91Ci/JJAGRiP6UiAMDrCSiXUQ1zlje6SIKQWc29zIhPF0sbhnEZvGPtzaExs0CTAfdj95QRnSREuqhhkAw5Tvlc+RAY1fsMRj2kThHkH6jARL+i6h8awZhTFJFS/RAyNCKEyIM1e/Tu0BpzuTCUcz0v/91Z4eLLl3Ph4oK99r37GygNwczaEORyg/pgOtEgPbaRWQ1iyQcg9SBldy/ahxzJFQYgJ9xfmsgBMyUZjjl9akfNsNMCekV8vz7t41XbUErKAJ+EY+ASPQ0hIZ4bNdA7aa7g6afm7O7lAYhmkYwYKCGiJKGCOg+05dIh8SHuTKZXBFJNR1KM1EnoWSVHJBQhEsyJ7InQYM1GIq2/BJh7PITmb+NQqu9qyQvmezFMX6SeKlBj459zDEEdTD2Lrw3wQwyOFzk0fv7L4X59iYOKedovIKi1DI0OQBFsVYLG98b4fM1yS9eMCwTDcT1smUjNCxchtgwAxZqSp6/3LkQ+j7VilsdRPxVQ4vEUT45PkZIuwzgHp6YQrAqKPcqhG7XHQrkz7QLgRsRTDoTDk5Dm5xmeCgMB7dvYzxA6FYxQPq+zBJ01htxtCoSEa4/7uMCuZavm2BQpWzsOkwt78nkxkwGeSw7ivi+BqkC/aPUo2qfGRJAsaRlvyTXmEYsvJRFazmYrbBxMKOVCSWjvCwP2xGIe1WOsR4TzFePAuFQ3yZaB5XBUg512dgxK+nOEKS7BmfqOI/tqbNg0qAVggLRwBLprnPGLwoHhjieFwyc4LBlwwtEXAyNxW9aB9gXqrBIcNfvwOXIokfuFRjSOBG0SKNgYjgqG6J4QP2n01WHUIWZgpj5l6BbZpI4vg6NaFEDBZDgGVNQcxKW2M9B9K4bmLAZzddYPXxBKiuKoYR4bCTjLXgzHJVaCo6Vac79NPX0ZddecxHSCgLllB3/7XrZJV5oSBEoLolrRwSSEwv3THJlmPT5IJjfcnaQDEsQ2AIDVC8ioAwB0pyckDNOsl9YOrQmUigyJqPkCIHo0pI2cDsHV8/knnWBys8vS1HL7vHLjpHJlRrlhOrlhLrlxIllmgw/JenfOXhHdw1dEWYYCmXlwlGHyo3IWRA6dnhol6zYAkEMX/BlQsX5meDJr1WKall+E7pq4lgMgOyBlso31AGgupjyhed+GJOfE/jj2vhUX0ar5CZLG3o4Bw286Hwx0Vzb/o5ePdr0s/A5W9z9NPBfwE8wSIykUCbxFGtoXJFmpkIBu9kcjMByyS/H2CIft8dbwYv7I5YvLFtkyA14y8A8xmANCFAuWKS4mIAD2c+7tUeK0nuhT2r/Di2iJgjzP04I3hZ/Ok/L5DzfroXMZPIPJJyf5lCRcBQjThfQbWjlSbb7xl7dH/B3XcRMlSM7fxdvDx894jlwHjMe7Cjxcopv7rzxC1cUvpO3dUn4R5tQlLPZDbE9yFVlUGcKKEzCsrfMorhrmibI9eNisxoaaCH0/izVBQpn6SmCBGh835VDogJDuP33o2aw9fJPxbKalGQenvYfSE2F8UpWT8JtfGWz/6xrY7ii2mhiX32PxLknQlDwsgotJQcWlII9+MRzc61sMW2xgOQDcioLuqRLTdyIwroLEt414mOQZ6b45MYh/XYUHmTKkNRrwBM3NLXlxZO8+b8GYRQZkS4brMLYLQ7b6EtpF2FUPQk1Xb6W2BWBYYH0QDI3iUMgf7FoYSqerMwhOTzBixWNSLy6TnSxhso9bldEH+XX2AZgz7OJmipgYq5eSgUEIBAcHLBRWMDCY5kPogZOwGYiJyLIYcjvBI5l15MQw0iBUN+DgntGgQhkOVKssh9eOQVD4dfSsxd49btGJWeRYQSmLcXmFxzMw9azOqNjwaYiCCMSCJSEolmsqsvhBPw9GD+ThWYpzBY2VDB94KJTIYXwdOszG6qMu4iBsAU8zh15zMm8Rh4XIg3EvhuDTSbg1YUoPC8+UnlnP0TPD+B5j345ay3bmIFzESCUOFei9mMyhVhfhIAM5Zw/g9KD6ngUuZtG/qajoOb7o0e465TiKf0nRLFncVAubQSx4L01J/aZVDvtwsWYK2rEMiiezNgI7hUJPJYRUOb+9mMNhCbkf24eCruhrR9/G4JwnQmyTC2gnZ6H6iYXY9hhRvBOQ4WyLDSA2Q6Cydg8g7aoCPav+CLAmD+g8zqLngK8XTLUvcOxPqutwgwoIzd5RC0VxYPQT+mpGmP3mdFiHGWqlZNS0WZZBsc/KH9xgN8sYNmazjOFKm2UMqAr0bLOM4eE2y1g2slnG8KCGRV63yDbLMpyvGHazjMJ4s4yicDBKMcUlOFPfYTbLKMh4IrNZloFwoFkAw1CTwtxmWcYzlgqONsuY5zz24MUPDgabHxycdkA4FDlK9kaGWc4eBrv0wWDQTXLY6puT04MeLDzNrnmziKvWfLeO24HD227xl5+X8ntv+YZb9n5BWqfKoTapQ5CD0tPcuLkBsBjhCpoSsh36rKVFLy/kcFyiwoH4cR0SDH0qCWY/hC6gJkGsAoTmWzGJSb03m5NHPS4XBgMLsRlEdEYgXjjOUFIkDIJ7PgwcCoaJeE8vg8117vOldy5JUbChSiFzGApsCXF5x6jiDOY3aL5yljVjC/ONsWuXHB6+oxkQGgUFzKSpKdRxKH7Dmi/MGzK6DZdtAld7eSnEfhhOECLxCQgt2kXJ8YtYGMWODICgLyCdOcl5LQGQ1BFAoDEBOcw/CTWZCVKjkTII9ep5UP696MyGyKLtha/ggFUmPRWYHsUsdKxdCrtFt7RZGbpIhlWezdms5n5RvY1jUuXqzFBJANMW+LR07lzgOvRiOrWmqUylApZKhgYTDL4Mbt7TOAsVcqcVFR2Gdo4JwD0joLvZEvRzAJL2kRDaJSZEfjVLkq5LFLqGyqGGHrK0wWaJcpZ2NQrRxguo30S+6PF8mRmNPJAr44FcD9qCEuKDBHs94xK0aNtFi/aJkh+PxtMuZlzdhPabTiOiCktkX1+gSfAHGCGQZraISuowAXiwDiHc8eH1fEhIj1eE2SVEw0QV0UjLAIcssbkj8EWKB/9aAUG+Xhp3uSTQ/fwmbWa7LwaB/RSt8aZXGYOiGYYhvDk35axfYbDvzvRuGFji8ddGKhzLJBuhCAPtECLw9RL2+k193o/DMnEcw2QjhbRPJRZ1tlNhO7gusJidi7T2Ql+vgKtXGVZJFkyOqXZwe9FmVN1KloO6E0apT2E0LMHFxzDS8D2RcPsMRNICPRkpYVZEZr+akGhEFzOg0rN/vwKRl3vo8pF6NhuysXsj5NC5EfIBc9vxAs3CEUkGjuiS0xc+9kKLe9WGOXGO23+DiTLUzXmO/Xgv+jD1zbnOUgzuTH+OFQX7vaUc0OZMTzgXksNkGp8zmNOItq9Ir3vsveqAgnwD0ENvi6nWZcBv5M+QDhcg4oMae7u6FT8Sie6Th58XrUbtTkUlIj2jA5AwyAckrFcgh7EnfdCCWIGiLhdKRc9kZCh4pSHD4gTWvt2wt+EMj4tbo3Mklf4kGWWpUSebhdE3q4W9ubnZ2ILn+GBPhuV091YBC0V755AfapQwbywaGd92ZDyCKiZDzdLh/BQWsTPYWjGjmuGZ3zDMsGjbUmR2U1lmxbLKwuicc5mjjv7IRpHHjKt9Iyry1HPwS0RF3O9uFvF1g5gg+AmHocPTmhYHgi8VCzNGRAx+aYyDoEkQQEuDQeDWORimuPywlr+Uk93IYa7j2AAP8bS6+3Uy6/U+C0sAnJ/G+yZ0Y44SHMT+8Aea3I9J9O48lP8Zy5BHdCbFYRi8DjmAAmdH+TlfVTzqsDkGH8M6oWZOj8LjJvpRwp9Hc4leQwrO5tOoBlLwdKA2EtIp1nBjMUKxAvzveJQ4UsISf9w9BKfksFHsErcUD57CR0Xdo9irK6xPcJRQYUxBfFf4qKMU+EKc3TpXiES4wuUjHNa51kwR+sIyx6PUnWpXCmavhISFiTx66YqBwq5SDQMXSRieQy+OEw/xFgjn3guJLuKpH0UhZeoxGczFCyyA0LEzzLVv2AtmTGY/qQiiQU8pPCiuiSKXlVFE033VIku0UR7WraKCw9FqB4OD9sGhaWWKZ3DxLnksL5Sjp6UqBnTLTzym3ZUCBqlZKHkRB6rjIMyybQEOn2wOCw7IYGiizeBl90rB+kr286CLS1jhuIyTKlacY+F975usuNU3yVSsIZrKaQ6qn+13gKJsBVmArZ1vsmDfb2AfhNKxUbPwansbx6ax21Uc6hZj7G3BeHWe4bPLzN5oOVqip/IzWCxojqHgDiTkVhr+UgDXHgHZrC5Sq5EDMsUjQLWGgYt4DViO+6cSh4+fVYKZikA4DotV4iojNA5YiS+zEEZD6K8KQ8WOeSSvm9sb5loqvpMKLqRmt1HRVVT+Hiq6hFq6gYqun3782/8HFBCrbxfZAAA=";

/* Liste des fichiers de test de la copie de travail (gzip+base64) : sert a signaler
   les fichiers presents d'un cote et pas de l'autre. */
/* Tables du PORTAIL CENTRAL : creees par l'installateur Python (install_v5_6_77*.py),
   jamais par drizzle/. Elles sont donc hors perimetre de la reference de schema et ne
   doivent pas apparaitre comme « en trop ». */
const HORS_REFERENCE = new Set(["schools", "school_memberships", "school_settings", "platform_users", "platform_sessions", "migration_identity_map"]);
const tableDeSig = (sig) => sig.split("|")[1];
const tableDeCol = (col) => col.split(".")[0];

const TESTS_B64 =
  "H4sIAA7rEmsC/5WXy3rjIAxG9/MuTL7ZzesQUGy1GBIhkrhPP8Lk1gawZ1dXRzbo9isMkeNuD96Mk6bPnY4RYpzAs3r88zcL9JvjL15g9AwDacbgd9poCxMaNYMmRTBg5GKKW736oJHT9IAjKs0M3mpvoAeeXjj1kSLjAc36SZ8+cD0G4m3st/dvcyHIr1cUEnfvkSyyMuEMpIceaPJbnVse1JA0WQX+EMiA/T8vOZhG6vk4KRo1ATD6QTn0vYKxOo77kN8bTTj2LmDDxasJb48d8KAndAhxDZnVHp0cb+iB6JdsvMZhA26DSbln4gZWMJpVZM1pC/6IQEnHBo9SSR1wxMOXugD08oRWzok8K2nBkPo3czBoM+fvOm1gmR3oLVw7Ls9bmdk42ESmo/xlu2zwPLp5PQJHPVNwTkllW2V1t+NOibSXV5pANhf4Uaq933ovgYjSqv7g0HQDGM0Ik1YYw2rF3VCCAxD0R15B+0AIbttnOeWCkEKPEYE2kA4PsJbbzGJQT83psKw/pGStMokITXJpWp2Vd5dTwq+v7nxg0BIsUhYlzxxo3sCOIVFUyyz7QSePvNP7CGtSUMBXMawCRyDzNiuKSVRt83dOKqvGGeHSMN/qYdJe6ruSjsI9JcsHxrcK/AlVe3GBjHYZkqjruXo7k0cl5A5i6dbqh4r2VDSnWIunyi+Camyl93VViRYrePG+zTPWnw2GQR6VPJwSVO8BUQ7IyyTAoQY0FOxpa0nXK2HiuWO9ILXc1yXvG9fSum/QInI9IBAO2P1OWSaBYh9qVVdL5BYj/vnrW0tUAe7y147bHanZlnzHNMn2XLcHubzikQJzvbAfshfVsvJVmWCTk9ITIbD1+XAXRCk9GfKYla46rLw+49DM/H1sqDjKklcjZEJNKMrwvkwXM0Fr7JwGtdf+Uw3gJRmN4xUJrgvvAsjURi5bQlNM7uBNxtsdffsVI4HNc96Meu/qrfm68IzB2UatEuTBwJ2Sz9Ot6nqbyNWfQQUQucq3lgTWzSS5UyvpiaOmrKxSjhPUgXBRU6C6sbsaPBDR+RLyTktxDrXkuZ7k9w2gR8FVd+15KVhKrwq9anwVoORNey1fmKuLV5Gm54ryDzsE5oRsDwAA";

const csv = (rows, cols) => {
  const esc = (v) => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [cols.join(";")].concat(rows.map((r) => cols.map((c) => esc(r[c])).join(";"))).join("\r\n") + "\r\n";
};
const w = (name, txt) => { fs.writeFileSync(path.join(OUT, name), txt, "utf8"); return name; };

(async () => {
  if (!CS) { console.error("Chaîne de connexion absente : renseignez AUDIT_CS ou DATABASE_URL dans " + path.join(PROJ, ".env.local")); process.exit(2); }
  const c = new Client({ connectionString: CS, statement_timeout: 120000 });
  await c.connect();
  const q = async (sql, params) => (await c.query(sql, params)).rows;
  const anomalies = [];
  const add = (o) => anomalies.push(o);

  await c.query("BEGIN TRANSACTION READ ONLY");
  await c.query("SET LOCAL statement_timeout = '120s'");

  /* 1 — identité du serveur */
  const info = (await q(`select current_database() db, current_user usr, version() v,
      current_setting('server_version_num')::int vnum, pg_encoding_to_char(encoding) enc,
      datcollate coll, datctype ctype, pg_size_pretty(pg_database_size(current_database())) taille
    from pg_database where datname = current_database()`))[0];

  /* 2 — inventaire */
  const inv = (await q(`select
      (select count(*) from pg_tables where schemaname='public') tables,
      (select count(*) from information_schema.columns where table_schema='public') columns,
      (select count(*) from pg_indexes where schemaname='public') indexes,
      (select count(*) from pg_constraint c join pg_class r on r.oid=c.conrelid join pg_namespace n on n.oid=r.relnamespace where n.nspname='public') constraints,
      (select count(*) from pg_views where schemaname='public') views,
      (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public') functions,
      (select count(*) from pg_trigger t join pg_class r on r.oid=t.tgrelid join pg_namespace n on n.oid=r.relnamespace where n.nspname='public' and not t.tgisinternal) triggers`))[0];

  /* 3 — garde-fous d'annulation */
  const guards = await q(`select r.relname table_name, c.conname, c.convalidated,
      pg_get_constraintdef(c.oid) definition
    from pg_constraint c join pg_class r on r.oid=c.conrelid join pg_namespace n on n.oid=r.relnamespace
    where n.nspname='public' and c.conname like '%\\_cancellation\\_check' order by 1`);
  const six = ["payments","aq_tuition_payments","teacher_payroll","expenses","aq_school_expenses","school_other_income"];
  const present = new Set(guards.map((g) => g.table_name));
  for (const t of six) if (!present.has(t)) add({ id: "AUTO-GARDE", module: "schema", objet: t, constat: "garde-fou _cancellation_check absent", preuve: "pg_constraint: 0 ligne", priorite: t.startsWith("aq_") || t === "school_other_income" ? "P2" : "P1" });
  for (const g of guards) if (!g.convalidated) add({ id: "AUTO-GARDE", module: "schema", objet: g.conname, constat: "contrainte NOT VALID (historique non vérifié)", preuve: "convalidated = false", priorite: "P2" });

  /* 4 — contraintes non validées, toutes */
  const invalid = await q(`select r.relname table_name, c.conname, c.contype
    from pg_constraint c join pg_class r on r.oid=c.conrelid join pg_namespace n on n.oid=r.relnamespace
    where n.nspname='public' and c.convalidated = false order by 1,2`);
  for (const i of invalid) add({ id: "AUTO-NOTVALID", module: "schema", objet: i.table_name + "." + i.conname, constat: "contrainte non validée sur l'historique", preuve: "convalidated=false", priorite: "P2" });

  /* 5 — tables sans clé primaire */
  const noPk = await q(`select t.table_name from information_schema.tables t
    where t.table_schema='public' and t.table_type='BASE TABLE'
      and not exists (select 1 from pg_constraint c join pg_class r on r.oid=c.conrelid join pg_namespace n on n.oid=r.relnamespace
                      where n.nspname='public' and r.relname=t.table_name and c.contype='p') order by 1`);
  for (const t of noPk) add({ id: "AUTO-NOPK", module: "schema", objet: t.table_name, constat: "table sans clé primaire (dédoublonnage impossible)", preuve: "pg_constraint contype='p' : 0", priorite: "P2" });

  /* 6 — clés étrangères : orphelins + index manquant */
  const fks = await q(`select r.relname src_table, a.attname src_col, rr.relname dst_table, ra.attname dst_col, c.conname
    from pg_constraint c
    join pg_class r on r.oid=c.conrelid join pg_namespace n on n.oid=r.relnamespace
    join pg_class rr on rr.oid=c.confrelid
    join lateral unnest(c.conkey) k on true
    join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k
    join lateral unnest(c.confkey) fk on true
    join pg_attribute ra on ra.attrelid=c.confrelid and ra.attnum=fk
    where n.nspname='public' and c.contype='f' order by 1,2`);
  const orphans = [];
  for (const f of fks) {
    try {
      const r = await q(`select count(*)::int n from public."${f.src_table}" s
        where s."${f.src_col}" is not null
          and not exists (select 1 from public."${f.dst_table}" d where d."${f.dst_col}" = s."${f.src_col}")`);
      if (r[0].n > 0) {
        orphans.push({ table_source: f.src_table, colonne: f.src_col, table_cible: f.dst_table, contrainte: f.conname, orphelins: r[0].n });
        add({ id: "AUTO-ORPH", module: "integrite", objet: f.src_table + "." + f.src_col, constat: r[0].n + " ligne(s) sans correspondance dans " + f.dst_table, preuve: "NOT EXISTS sur " + f.conname, priorite: "P1" });
      }
    } catch (e) { orphans.push({ table_source: f.src_table, colonne: f.src_col, table_cible: f.dst_table, contrainte: f.conname, orphelins: "ERREUR: " + e.message }); }
  }
  const fkNoIndex = await q(`select r.relname table_name, a.attname col, c.conname
    from pg_constraint c join pg_class r on r.oid=c.conrelid join pg_namespace n on n.oid=r.relnamespace
    join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
    where n.nspname='public' and c.contype='f' and array_length(c.conkey,1)=1
      and not exists (select 1 from pg_index i where i.indrelid=c.conrelid and i.indkey[0]=c.conkey[1])
    order by 1`);
  if (fkNoIndex.length) add({ id: "AUTO-FKIDX", module: "performance", objet: fkNoIndex.length + " colonnes FK", constat: "clés étrangères sans index de support (ex. : " + fkNoIndex.slice(0, 8).map((f) => f.table_name + "." + f.col).join(", ") + (fkNoIndex.length > 8 ? ", …" : "") + ")", preuve: "pg_index: aucun index sur la colonne référençante", priorite: "P3" });

  /* 7 — doublons sur les contraintes d'unicité */
  const uniq = await q(`select r.relname table_name, c.conname, pg_get_constraintdef(c.oid) definition
    from pg_constraint c join pg_class r on r.oid=c.conrelid join pg_namespace n on n.oid=r.relnamespace
    where n.nspname='public' and c.contype='u' order by 1`);
  const dupes = [];

  /* 8 — séquences désynchronisées */
  const seqs = await q(`select s.relname seq, t.relname tbl, a.attname col
    from pg_class s join pg_depend d on d.objid=s.oid and d.deptype in ('a','i')
    join pg_class t on t.oid=d.refobjid join pg_attribute a on a.attrelid=t.oid and a.attnum=d.refobjsubid
    join pg_namespace n on n.oid=s.relnamespace where s.relkind='S' and n.nspname='public' order by 2,3`);
  const seqRows = [];
  for (const s of seqs) {
    try {
      const r = await q(`select coalesce(max("${s.col}"),0)::bigint m from public."${s.tbl}"`);
      const v = await q(`select last_value::bigint lv, is_called from public."${s.seq}"`);
      const last = BigInt(v[0].lv); const max = BigInt(r[0].m);
      const decale = max > last;
      seqRows.push({ sequence: s.seq, table: s.tbl, colonne: s.col, last_value: String(last), max_colonne: String(max), etat: decale ? "DÉCALÉE (prochain id en collision)" : "ok" });
      if (decale) add({ id: "AUTO-SEQ", module: "integrite", objet: s.seq, constat: "séquence en retard sur les données (max=" + max + ", last_value=" + last + ")", preuve: "comparaison last_value / max(colonne)", priorite: "P1" });
    } catch (e) { seqRows.push({ sequence: s.seq, table: s.tbl, colonne: s.col, last_value: "?", max_colonne: "?", etat: "ERREUR: " + e.message }); }
  }

  /* 9 — privilèges et RLS */
  const rls = (await q(`select count(*)::int total, count(*) filter (where relrowsecurity)::int avec_rls
    from pg_class r join pg_namespace n on n.oid=r.relnamespace where n.nspname='public' and r.relkind='r'`))[0];
  const pub = await q(`select table_name, privilege_type from information_schema.role_table_grants
    where table_schema='public' and grantee='PUBLIC' order by 1,2`);
  for (const p of pub) add({ id: "AUTO-PRIV", module: "securite", objet: p.table_name, constat: "privilège " + p.privilege_type + " accordé à PUBLIC", preuve: "information_schema.role_table_grants", priorite: "P2" });

  /* 10 — volumétrie des tables métier */
  const volum = await q(`select r.relname table_name, r.reltuples::bigint estimation
    from pg_class r join pg_namespace n on n.oid=r.relnamespace
    where n.nspname='public' and r.relkind='r' order by r.reltuples desc, 1`);
  const volumExact = [];
  for (const t of volum.slice(0, 40)) {
    try {
      const r = await q(`select count(*)::int n from public."${t.table_name}"`);
      volumExact.push({ table_name: t.table_name, lignes: r[0].n, estimation_planificateur: String(t.estimation) });
    } catch (e) { volumExact.push({ table_name: t.table_name, lignes: "ERREUR", estimation_planificateur: String(t.estimation) }); }
  }

  /* 11 — journal de migrations */
  const ledger = await q(`select table_name from information_schema.tables
    where table_schema='public' and table_name in ('schema_migrations','migrations','__drizzle_migrations','drizzle_migrations')`);
  if (!ledger.length) add({ id: "AUTO-LEDGER", module: "schema", objet: "public", constat: "aucun journal de migrations appliquées", preuve: "information_schema.tables: 0 ligne", priorite: "P0" });

  /* 12 — colonne school présente ? */
  const schoolCols = await q(`select table_name, column_name from information_schema.columns
    where table_schema='public' and column_name in ('school','school_id') order by 1`);
  const noSchool = (await q(`select r.relname from pg_class r join pg_namespace n on n.oid=r.relnamespace
    where n.nspname='public' and r.relkind='r' and (r.relname like 'aq\\_%' or r.relname like 'ot\\_%')
      and not exists (select 1 from information_schema.columns c where c.table_schema='public' and c.table_name=r.relname and c.column_name in ('school','school_id'))
    order by 1`)).map((r) => r.relname);

  /* 12bis - comparaison au schema de reference, par SIGNATURES (insensible a la version) */
  const SQL_SIG = `select r.relname t, c.contype::text k, c.conname n,
  case c.contype
    when 'c' then 'c|' || r.relname || '|' || regexp_replace(lower(pg_get_constraintdef(c.oid)), '\\s+', ' ', 'g')
    when 'f' then 'f|' || r.relname || '|' || (
        select string_agg(a.attname, ',' order by x.o) from unnest(c.conkey) with ordinality x(attnum,o)
        join pg_attribute a on a.attrelid=c.conrelid and a.attnum=x.attnum)
      || '->' || rr.relname || '(' || (
        select string_agg(ra.attname, ',' order by y.o) from unnest(c.confkey) with ordinality y(attnum,o)
        join pg_attribute ra on ra.attrelid=c.confrelid and ra.attnum=y.attnum) || ')'
    else c.contype::text || '|' || r.relname || '|' || (
        select string_agg(a.attname, ',' order by x.o) from unnest(c.conkey) with ordinality x(attnum,o)
        join pg_attribute a on a.attrelid=c.conrelid and a.attnum=x.attnum)
  end as sig
from pg_constraint c
join pg_class r on r.oid=c.conrelid
left join pg_class rr on rr.oid=c.confrelid
join pg_namespace ns on ns.oid=r.relnamespace
where ns.nspname='public' and c.contype in ('c','f','p','u') order by 1,2,3`;

  let ecarts = { tables_manquantes: [], tables_en_trop: [], hors_reference: [], contraintes_manquantes: [], contraintes_en_trop: [], renommages: [], notnull_manquants: [], notnull_en_trop: [] };
  let ecartsErreur = null;
  try {
    const ref = JSON.parse(zlib.gunzipSync(Buffer.from(REF_B64, "base64")).toString("utf8"));
    const mesTables = (await q(`select tablename from pg_tables where schemaname='public' order by 1`)).map((r) => r.tablename);
    const mesCons = await q(SQL_SIG);
    const mesNn = await q(`select r.relname t, a.attname col from pg_attribute a
      join pg_class r on r.oid=a.attrelid join pg_namespace ns on ns.oid=r.relnamespace
      where ns.nspname='public' and r.relkind='r' and a.attnum>0 and not a.attisdropped and a.attnotnull order by 1,2`);
    const setT = new Set(mesTables), refT = new Set(ref.tables);
    const moins = (a, b) => [...a].filter((x) => !b.has(x)).sort();
    ecarts.tables_manquantes = moins(refT, setT);
    ecarts.hors_reference = [...setT].filter((t) => HORS_REFERENCE.has(t)).sort();
    ecarts.tables_en_trop = moins(setT, refT).filter((t) => !HORS_REFERENCE.has(t));

    const sigBase = new Map(), sigRef = new Map();
    for (const r of mesCons) { if (!sigBase.has(r.sig)) sigBase.set(r.sig, new Set()); sigBase.get(r.sig).add(r.n); }
    for (const r of ref.contraintes) { if (!sigRef.has(r.sig)) sigRef.set(r.sig, new Set()); sigRef.get(r.sig).add(r.n); }
    ecarts.contraintes_manquantes = moins(new Set(sigRef.keys()), new Set(sigBase.keys()));
    ecarts.contraintes_en_trop = moins(new Set(sigBase.keys()), new Set(sigRef.keys()))
      .filter((sig) => !HORS_REFERENCE.has(tableDeSig(sig)));
    for (const [sig, noms] of sigRef) {
      if (!sigBase.has(sig)) continue;
      const autres = [...sigBase.get(sig)];
      if (autres.some((x) => !noms.has(x))) ecarts.renommages.push(sig.split("|")[1] + " : " + [...noms].join(", ") + "  ->  " + autres.join(", "));
    }
    const setN = new Set(mesNn.map((r) => r.t + "." + r.col)), refN = new Set(ref.notNull);
    ecarts.notnull_manquants = moins(refN, setN);
    ecarts.notnull_en_trop = moins(setN, refN).filter((c) => !HORS_REFERENCE.has(tableDeCol(c)));

    const signaler = (liste, module, quoi, prio) => {
      if (!liste.length) return;
      if (liste.length <= 12) { for (const x of liste) add({ id: "AUTO-ECART", module, objet: x, constat: quoi, preuve: "comparaison par signature au schema des 28 migrations", priorite: prio }); }
      else add({ id: "AUTO-ECART", module, objet: liste.length + " elements", constat: quoi + " (ex. : " + liste.slice(0, 6).join(" ; ") + " ...)", preuve: "comparaison par signature au schema des 28 migrations", priorite: prio });
    };
    signaler(ecarts.tables_manquantes, "schema", "table presente dans le schema de reference et absente de cette base", "P0");
    signaler(ecarts.tables_en_trop, "schema", "table presente dans cette base et absente du schema de reference", "P1");
    signaler(ecarts.contraintes_manquantes, "schema", "contrainte absente (signature introuvable dans cette base)", "P1");
    signaler(ecarts.contraintes_en_trop, "schema", "contrainte inattendue (signature absente du schema de reference)", "P2");
    signaler(ecarts.notnull_manquants, "schema", "colonne NOT NULL dans la reference, nullable ici", "P2");
    signaler(ecarts.notnull_en_trop, "schema", "colonne NOT NULL ici, nullable dans la reference", "P2");
  } catch (e) {
    ecartsErreur = e.message;
    add({ id: "AUTO-ECART", module: "schema", objet: "reference", constat: "comparaison impossible", preuve: e.message, priorite: "P2" });
  }

  await c.query("ROLLBACK");

  /* 13 — métriques de code (lecture seule, sans exécuter de test) */
  const compteur = (dir, filtre) => {
    let n = 0; const walk = (d) => { for (const e of module_readdir(d)) { const p = path.join(d, e); const st = statSafe(p); if (st.isDirectory()) walk(p); else if (filtre(p)) n++; } };
    walk(dir); return n;
  };
  function module_readdir(d) { try { return fs.readdirSync(d); } catch (e) { return []; } }
  function statSafe(p) { try { return fs.statSync(p); } catch (e) { return { isDirectory: () => false }; } }
  const lire = (p) => { try { return fs.readFileSync(p, "utf8"); } catch (e) { return ""; } };
  const routes = [];
  const collect = (d) => { for (const e of module_readdir(d)) { const p = path.join(d, e); const st = statSafe(p); if (st.isDirectory()) collect(p); else if (e === "route.ts") routes.push(p); } };
  collect(path.join(PROJ, "src", "app", "api"));
  const garde = routes.filter((p) => /getCurrentUser|getAqUser|authorize|requirePermission|holdsPermission/.test(lire(p)));
  const origine = routes.filter((p) => /requestOriginAllowed/.test(lire(p)));
  const tests = [];
  const collectTests = (d) => { for (const e of module_readdir(d)) { const p = path.join(d, e); const st = statSafe(p); if (st.isDirectory()) collectTests(p); else if (/\.test\.tsx?$/.test(e)) tests.push(p); } };
  collectTests(path.join(PROJ, "tests")); collectTests(path.join(PROJ, "src"));
  let cas = 0; let ddl = 0;
  for (const t of tests) { const s = lire(t); cas += (s.match(/\b(it|test)(\.each\([^)]*\))?\(/g) || []).length; if (/create table|alter table|drop table/i.test(s)) ddl++; }
  const migr = module_readdir(path.join(PROJ, "drizzle")).filter((f) => /^\d{4}_.*\.sql$/.test(f));
  const code = [
    { metrique: "routes API (route.ts)", valeur: routes.length },
    { metrique: "routes avec garde d'authentification", valeur: garde.length },
    { metrique: "routes vérifiant l'origine (CSRF)", valeur: origine.length },
    { metrique: "fichiers de test", valeur: tests.length },
    { metrique: "cas de test déclarés", valeur: cas },
    { metrique: "fichiers de test contenant du DDL", valeur: ddl },
    { metrique: "migrations .sql", valeur: migr.length },
    { metrique: "migrations .down.sql", valeur: migr.filter((f) => f.endsWith(".down.sql")).length },
    { metrique: "composants .tsx", valeur: compteur(path.join(PROJ, "src"), (p) => p.endsWith(".tsx")) },
    { metrique: "modules src/lib .ts", valeur: compteur(path.join(PROJ, "src", "lib"), (p) => p.endsWith(".ts")) },
  ];
  if (garde.length < routes.length) add({ id: "AUTO-ROUTE", module: "securite", objet: "src/app/api", constat: (routes.length - garde.length) + " route(s) sans garde in-process", preuve: "lecture des route.ts", priorite: "P1" });
  if (tests.length === 0) add({ id: "AUTO-TEST", module: "tests", objet: "tests/", constat: "aucun fichier de test lu — vérifier AUDIT_PROJECT", preuve: "scan " + PROJ, priorite: "P2" });

  /* écritures */
  const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  w("DATABASE_INTEGRITY_REPORT.md", [
    "# Rapport d'intégrité — base `" + info.db + "`",
    "",
    "> Généré par `Audit-V5-6.78.ps1` (lecture seule, transaction `READ ONLY`) le " + ts + ".",
    "",
    "## 1. Instance",
    "",
    "| Élément | Valeur |", "|---|---|",
    "| Version | " + String(info.v).split(" on ")[0] + " |",
    "| server_version_num | " + info.vnum + " |",
    "| Base | `" + info.db + "` |",
    "| Utilisateur | `" + info.usr + "` |",
    "| Encodage / collation | " + info.enc + " / " + info.coll + " |",
    "| Taille | " + info.taille + " |",
    "",
    "## 2. Inventaire",
    "",
    "| Objet | Nombre |", "|---|---|",
    "| Tables | " + inv.tables + " |", "| Colonnes | " + inv.columns + " |",
    "| Index | " + inv.indexes + " |", "| Contraintes | " + inv.constraints + " |",
    "| Vues | " + inv.views + " |", "| Fonctions | " + inv.functions + " |",
    "| Déclencheurs | " + inv.triggers + " |",
    "",
    "## 3. Garde-fous d'annulation (attendu : 6)",
    "",
    guards.length ? "| Table | Contrainte | Validée | Définition |\n|---|---|---|---|" : "Aucun garde-fou `_cancellation_check` trouvé.",
    ...guards.map((g) => "| " + g.table_name + " | `" + g.conname + "` | " + (g.convalidated ? "oui" : "**non**") + " | `" + String(g.definition).replace(/\|/g, "\\|") + "` |"),
    "",
    "## 4. Contraintes non validées",
    "",
    invalid.length ? "| Table | Contrainte | Type |\n|---|---|---|" : "Aucune.",
    ...invalid.map((i) => "| " + i.table_name + " | `" + i.conname + "` | " + i.contype + " |"),
    "",
    "## 5. Tables sans clé primaire",
    "",
    noPk.length ? noPk.map((t) => "- `" + t.table_name + "`").join("\n") : "Aucune.",
    "",
    "## 6. Intégrité référentielle",
    "",
    "Clés étrangères inspectées : **" + fks.length + "** ; orphelins détectés : **" + orphans.filter((o) => typeof o.orphelins === "number" && o.orphelins > 0).length + "**.",
    orphans.filter((o) => typeof o.orphelins === "number" && o.orphelins > 0).length ? "" : "Aucun orphelin.",
    "",
    "## 7. Séquences",
    "",
    "Séquences inspectées : **" + seqRows.length + "** ; décalées : **" + seqRows.filter((s) => s.etat !== "ok").length + "**.",
    "",
    "## 8. Privilèges et isolation",
    "",
    "- Tables : " + rls.total + " ; avec RLS activée : **" + rls.avec_rls + "**.",
    "- Privilèges accordés à `PUBLIC` : **" + pub.length + "**.",
    "- Tables préfixées `aq_`/`ot_` sans colonne `school` : " + (noSchool.length ? noSchool.join(", ") : "aucune"),
    "",
    "## 9. Journal de migrations",
    "",
    ledger.length ? "Présent : " + ledger.map((l) => "`" + l.table_name + "`").join(", ") : "**Absent** — voir anomalie `AUTO-LEDGER` (P0).",
    "",
    "## 10. Anomalies détectées automatiquement",
    "",
    "| Réf. | Module | Objet | Constat | Priorité |", "|---|---|---|---|---|",
    ...anomalies.map((a) => "| " + a.id + " | " + a.module + " | `" + a.objet + "` | " + String(a.constat).replace(/\|/g, "\\|") + " | " + a.priorite + " |"),
    ""
  ].join("\n"));
  w("ANOMALIES_AUTO.csv", csv(anomalies, ["id", "module", "objet", "constat", "preuve", "priorite"]));
  w("GARDE_FOUS.csv", csv(guards, ["table_name", "conname", "convalidated", "definition"]));
  w("INTEGRITE_REFERENTIELLE.csv", csv(orphans, ["table_source", "colonne", "table_cible", "contrainte", "orphelins"]));
  w("SEQUENCES.csv", csv(seqRows, ["sequence", "table", "colonne", "last_value", "max_colonne", "etat"]));
  w("VOLUMETRIE.csv", csv(volumExact, ["table_name", "lignes", "estimation_planificateur"]));
  w("PRIVILEGES.csv", csv(pub, ["table_name", "privilege_type"]));
  w("CODE_METRIQUES.csv", csv(code, ["metrique", "valeur"]));
  const lignesEcarts = [];
  const pousser = (type, sens, liste) => { for (const x of liste) lignesEcarts.push({ type, sens, element: x }); };
  if (!ecartsErreur) {
    pousser("table", "manquante", ecarts.tables_manquantes);
    pousser("table", "en trop", ecarts.tables_en_trop);
    pousser("contrainte", "manquante", ecarts.contraintes_manquantes);
    pousser("contrainte", "en trop", ecarts.contraintes_en_trop);
    pousser("renommage", "sans consequence", ecarts.renommages);
    pousser("not-null", "manquant", ecarts.notnull_manquants);
    pousser("not-null", "en trop", ecarts.notnull_en_trop);
  }
  w("ECARTS_SCHEMA.csv", csv(lignesEcarts, ["type", "sens", "element"]));
  const titre = (t, liste) => liste.length ? ["", "## " + t + " (" + liste.length + ")", "", ...liste.map((x) => "- `" + x + "`")] : ["", "## " + t + " (0)", "", "Aucun."];
  w("ECARTS_SCHEMA.md", [
    "# Ecarts entre la base auditee et le schema de reference",
    "",
    "> Reference : socle `0000_baseline.sql` + 28 migrations montantes.",
    "> Comparaison par **signature** : colonnes d'une cle, cible d'une cle etrangere, definition normalisee d'un",
    "> CHECK, ensemble des colonnes NOT NULL. Elle est donc insensible a la version majeure du serveur ET aux",
    "> renommages : un simple changement de nom est classe « sans consequence », pas « manquant ».",
    "",
    ecartsErreur ? "**Comparaison impossible** : " + ecartsErreur : "",
    "",
    "| Ensemble | Manquants dans la base | En trop dans la base | Sans consequence |", "|---|---|---|---|",
    "| Tables | " + ecarts.tables_manquantes.length + " | " + ecarts.tables_en_trop.length + " | — |",
    "| Contraintes | " + ecarts.contraintes_manquantes.length + " | " + ecarts.contraintes_en_trop.length + " | " + ecarts.renommages.length + " |",
    "| Colonnes NOT NULL | " + ecarts.notnull_manquants.length + " | " + ecarts.notnull_en_trop.length + " | — |",
    ...titre("Tables manquantes", ecarts.tables_manquantes),
    ...titre("Tables en trop", ecarts.tables_en_trop),
    ...titre("Hors perimetre de la reference (portail central, provisionne par l'installateur Python)", ecarts.hors_reference),
    ...titre("Contraintes manquantes (signature introuvable)", ecarts.contraintes_manquantes),
    ...titre("Contraintes en trop (signature inconnue)", ecarts.contraintes_en_trop),
    ...titre("Renommages (meme signature, nom different)", ecarts.renommages),
    ...titre("Colonnes NOT NULL devenues nullables", ecarts.notnull_manquants),
    ...titre("Colonnes NOT NULL ajoutees", ecarts.notnull_en_trop),
    ""
  ].filter((x) => x !== null).join("\n"));

  /* inventaire des fichiers de test : copie de travail vs installation */
  const refTests = zlib.gunzipSync(Buffer.from(TESTS_B64, "base64")).toString("utf8").split("\n").filter(Boolean);
  const mesTests = tests.map((p) => path.relative(PROJ, p).split(path.sep).join("/"));
  const setMT = new Set(mesTests), setRT = new Set(refTests);
  const testsAbsents = refTests.filter((x) => !setMT.has(x)).sort();
  const testsEnPlus = mesTests.filter((x) => !setRT.has(x)).sort();
  w("ECARTS_TESTS.md", [
    "# Fichiers de test : installation vs copie de travail de l'audit",
    "",
    "| Ensemble | Nombre |", "|---|---|",
    "| Fichiers sur cette installation | " + mesTests.length + " |",
    "| Fichiers dans la copie de travail | " + refTests.length + " |",
    "| Presents ici et absents de la copie | " + testsEnPlus.length + " |",
    "| Presents dans la copie et absents ici | " + testsAbsents.length + " |",
    ...titre("Presents dans la copie de travail, absents ici", testsAbsents),
    ...titre("Presents ici, absents de la copie de travail", testsEnPlus),
    ""
  ].join("\n"));

  const byPrio = { P0: 0, P1: 0, P2: 0, P3: 0 };
  for (const a of anomalies) byPrio[a.priorite] = (byPrio[a.priorite] || 0) + 1;
  console.log("");
  console.log("  Base        : " + info.db + " (" + String(info.v).split(" on ")[0] + ")");
  console.log("  Tables      : " + inv.tables + " | contraintes : " + inv.constraints + " | garde-fous : " + guards.length + "/6");
  console.log("  Orphelins   : " + orphans.filter((o) => typeof o.orphelins === "number" && o.orphelins > 0).length + " FK | séquences décalées : " + seqRows.filter((s) => s.etat !== "ok").length);
  console.log("  Code        : " + routes.length + " routes (" + garde.length + " gardées), " + tests.length + " fichiers de test, " + cas + " cas");
  if (ecartsErreur) {
    console.log("  Ecarts schema: comparaison impossible (" + ecartsErreur + ")");
  } else {
    const court = (liste, n) => liste.length ? " [" + liste.slice(0, n).join(", ") + (liste.length > n ? ", ..." : "") + "]" : "";
    console.log("  Ecarts schema: manquants " + (ecarts.tables_manquantes.length + ecarts.contraintes_manquantes.length + ecarts.notnull_manquants.length)
      + " (tables " + ecarts.tables_manquantes.length + ", contraintes " + ecarts.contraintes_manquantes.length + ", not-null " + ecarts.notnull_manquants.length + ")"
      + " | en trop " + (ecarts.tables_en_trop.length + ecarts.contraintes_en_trop.length + ecarts.notnull_en_trop.length)
      + " | renommages " + ecarts.renommages.length);
    if (ecarts.tables_manquantes.length) console.log("    tables manquantes :" + court(ecarts.tables_manquantes, 8));
    if (ecarts.tables_en_trop.length) console.log("    tables en trop    :" + court(ecarts.tables_en_trop, 8));
    if (ecarts.hors_reference.length) console.log("    hors reference    : " + ecarts.hors_reference.length + " table(s) du portail central (ignorees)");
  }
  console.log("  Fichiers test: " + tests.length + " ici | " + testsAbsents.length + " de la copie de travail absents ici");
  console.log("  Anomalies   : P0=" + byPrio.P0 + " P1=" + byPrio.P1 + " P2=" + byPrio.P2 + " P3=" + byPrio.P3);
  console.log("  Rapports    : " + OUT);
  await c.end();
  process.exit(0);
})().catch((e) => { console.error("Échec de l'audit : " + e.message); process.exit(1); });
