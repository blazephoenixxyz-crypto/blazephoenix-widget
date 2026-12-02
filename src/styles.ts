// Scoped to the Shadow Root. Colours follow the BlazePhoenix site (ink, bone, electric blue).
export const STYLES = `
:host{all:initial;display:block}
.card{--bg:rgb(9 15 26);--well:rgb(15 24 38);--line:rgb(36 52 80);--tx:rgb(234 246 255);--mut:rgb(119 145 173);--acc:rgb(41 224 255);--acc2:rgb(31 162 255);--err:#ff6b6b;--ok:#3ddc97;
position:relative;box-sizing:border-box;width:100%;max-width:440px;padding:16px;border-radius:20px;background:var(--bg);color:var(--tx);border:1px solid var(--line);
font:14px/1.4 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;box-shadow:0 0 0 1px rgb(41 224 255/.06),0 12px 40px rgb(0 0 0/.35)}
.card.light{--bg:#fff;--well:rgb(228 235 245);--line:rgb(190 202 222);--tx:rgb(8 14 40);--mut:rgb(66 78 120);--acc:rgb(11 91 176);--acc2:rgb(20 100 196);box-shadow:0 12px 40px rgb(8 14 40/.12)}
*{box-sizing:border-box}
button{font:inherit;color:inherit;cursor:pointer}
input{font:inherit;color:inherit}
.head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;gap:8px}
.head-r{display:flex;gap:6px;align-items:center}
.title{font-weight:800;font-size:17px;letter-spacing:.01em}
.chain{background:var(--well);border:1px solid var(--line);border-radius:10px;padding:6px 8px;color:var(--tx);font:inherit;font-size:13px}
.acct{background:var(--well);border:1px solid var(--line);border-radius:10px;padding:6px 8px;font-size:12px;font-family:ui-monospace,monospace}
.box{background:var(--well);border:1px solid var(--line);border-radius:14px;padding:12px}
.lbl{display:flex;justify-content:space-between;color:var(--mut);font-size:12px;margin-bottom:6px}
.usd{color:var(--mut);font-size:12px;min-height:16px;margin-top:4px}
.bal{background:none;border:0;padding:0;color:var(--mut);font-size:12px}
.bal:hover{color:var(--acc)}
.row{display:flex;align-items:center;gap:8px}
.amt,.out{flex:1;min-width:0;background:none;border:0;outline:0;font-size:26px;font-weight:600;padding:0}
.out{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.amt::placeholder{color:var(--mut)}
.tok{display:flex;align-items:center;gap:6px;padding-left:6px!important;background:var(--bg);border:1px solid var(--line);border-radius:999px;padding:6px 12px;font-weight:700;white-space:nowrap}
.caret{color:var(--mut);font-size:11px}
.flip-wrap{display:flex;justify-content:center;margin:-6px 0;position:relative;z-index:1}
.flip{width:32px;height:32px;border-radius:10px;background:var(--bg);border:1px solid var(--line);color:var(--acc)}
.settings{margin-top:12px;display:grid;gap:8px;font-size:13px;color:var(--mut)}
.srow{display:flex;justify-content:space-between;align-items:center;gap:8px}
.chips{display:flex;align-items:center;gap:4px}
.chip{background:var(--well);border:1px solid var(--line);border-radius:8px;padding:3px 8px;font-size:12px}
.chip.on{border-color:var(--acc);color:var(--acc)}
.slip{width:46px;background:var(--well);border:1px solid var(--line);border-radius:8px;padding:3px 6px;font-size:12px;text-align:right}
.min{width:120px;background:var(--well);border:1px solid var(--line);border-radius:8px;padding:4px 8px;font-size:13px;text-align:right}
.pct{font-size:12px}
.details{margin-top:10px;display:grid;gap:4px;font-size:12.5px}
.drow{display:flex;justify-content:space-between;gap:12px;color:var(--mut)}
.drow span:last-child{color:var(--tx);text-align:right}
.drow a{color:var(--acc);text-decoration:none}
.status{min-height:0;margin-top:10px;font-size:13px;color:var(--mut)}
.status.error{color:var(--err)}
.status.ok{color:var(--ok)}
.status a{color:var(--acc)}
.cta{width:100%;margin-top:12px;padding:14px;border:0;border-radius:14px;font-weight:800;font-size:15px;color:#031018;background:linear-gradient(90deg,var(--acc),var(--acc2))}
.card.light .cta{color:#fff}
.cta:disabled{opacity:.45;cursor:default}
.foot{display:flex;align-items:center;justify-content:center;gap:6px;margin-top:12px;font-size:12px;color:var(--mut);text-decoration:none}
.foot img{border-radius:50%}
.foot b{color:var(--tx)}
.foot:hover b{color:var(--acc)}
.sheet{position:absolute;inset:0;z-index:5;background:var(--bg);border-radius:20px;padding:16px;display:flex;flex-direction:column}
.x{background:none;border:0;font-size:22px;line-height:1;color:var(--mut)}
.search{width:100%;background:var(--well);border:1px solid var(--line);border-radius:12px;padding:10px 12px;outline:0}
.plist{margin-top:10px;overflow:auto;flex:1;display:grid;align-content:start;gap:2px}
.prow{display:flex;align-items:center;gap:10px;text-align:left;background:none;border:0;border-radius:10px;padding:8px}
.pname{display:flex;flex-direction:column;min-width:0}
.ticon{flex:none;border-radius:50%;background:var(--line);object-fit:cover}
.ticon.mono{display:inline-flex;align-items:center;justify-content:center;font-weight:800;color:#031018;background:linear-gradient(135deg,var(--acc),var(--acc2))}
.prow:hover{background:var(--well)}
.prow span{color:var(--mut);font-size:12px}
.prow.imp b{color:var(--acc)}
.pscroll{overflow:auto;flex:1;min-height:0}
.pscroll .plist{overflow:visible;flex:none}
.phead,.pmore{font-size:12px;color:var(--mut);padding:8px}
.phead{border-top:1px solid var(--line);margin-top:4px}
.prow em.issuer{font-style:normal;font-size:11px;color:var(--acc);font-weight:600}
.prow span.addr{font-family:ui-monospace,monospace;font-size:11px}
.prow.stock{box-shadow:inset 2px 0 0 var(--acc)}
.badge{font-style:normal;font-size:10px;font-weight:700;margin-left:6px;padding:1px 6px;border-radius:999px;border:1px solid var(--acc);color:var(--acc);vertical-align:1px}
.drow span.issuer{color:var(--acc);font-weight:600}
.drow span.issuer i.verified{font-style:normal;color:var(--ok)}
.drow span.tp{font-size:10.5px;text-align:left;color:var(--mut);font-weight:400;line-height:1.35}
.alerts{display:flex;flex-direction:column;gap:8px;margin-top:10px}
.alerts:empty{display:none}
.alert{border-radius:12px;padding:10px 12px;font-size:12.5px;border:1px solid}
.alert p{margin:4px 0 0}
.alert a{color:inherit;font-weight:600}
.alert.caution{--a:#f5b942;border-color:color-mix(in srgb,var(--a) 55%,transparent);background:color-mix(in srgb,var(--a) 10%,transparent);color:var(--tx)}
.alert.caution b{color:var(--a)}
.alert.danger{--a:#ff5c5c;border-color:var(--a);background:color-mix(in srgb,var(--a) 14%,transparent);color:var(--tx)}
.alert.danger b{color:var(--a)}
.accept{display:flex;gap:8px;align-items:flex-start;margin-top:8px;font-weight:600;cursor:pointer}
.accept input{margin-top:2px;accent-color:var(--a)}
`;
