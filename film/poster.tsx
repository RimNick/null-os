import { createRoot } from 'react-dom/client'; import { avatarOf, avatarUrl } from '../src/client/components/Avatar'; import { CityScene } from '../src/client/components/lobbyArt';
import '../src/client/styles/base.css'; import '@fontsource/chakra-petch/latin-600.css'; import '@fontsource/chakra-petch/latin-700.css'; import '@fontsource/chakra-petch/latin-500.css';
const cut = (name: string) => avatarUrl(avatarOf({ name, isBot: true }), true);
const crew: Array<[string, number, number, number]> = [['Gank of America', -70, 560, 380], ['Game of Loans', 770, 550, 380], ['Bounce Hunter', 95, 470, 330], ['Stop Loss Steve', 655, 465, 330]];
const css = `html,body{margin:0;background:#050907}.p{position:relative;width:1080px;height:1350px;overflow:hidden;background:#07100b;font-family:'Chakra Petch';color:#f5faf3}
.city{position:absolute;inset:120px -560px 200px;color:#e0707c}.city svg{width:100%;height:100%}
.tint{position:absolute;inset:0;background:radial-gradient(46% 38% at 50% 58%,rgba(186,255,134,.34),transparent 75%),linear-gradient(#050907 6%,rgba(5,9,7,.5) 34%,rgba(5,9,7,.1) 55%,rgba(5,9,7,.96) 80%,#050907)}
.a{position:absolute;image-rendering:pixelated}.crew{filter:brightness(.34) saturate(.7)}
.kev{left:175px;top:345px;width:730px;height:730px;filter:drop-shadow(0 0 5px #baff86) drop-shadow(0 0 60px rgba(186,255,134,.55))}
.fade{position:absolute;left:0;right:0;bottom:0;height:420px;background:linear-gradient(transparent,#050907 30%)}
h1{position:absolute;top:44px;left:0;right:0;margin:0;text-align:center;font:700 137px/1 'Chakra Petch';letter-spacing:-.01em;text-shadow:0 6px 0 rgba(0,0,0,.6),0 0 40px #000}
h2{position:absolute;top:196px;left:0;right:0;margin:0;text-align:center;font:700 70px/1.12 'Chakra Petch';text-shadow:0 4px 0 rgba(0,0,0,.6),0 0 30px #000}h2 b{color:#ffc850;font-weight:700}
.sb{position:absolute;left:90px;right:90px;bottom:236px;display:grid;gap:10px}.r{display:flex;align-items:center;height:82px;padding:0 30px;background:rgba(9,16,12,.94);border:2px solid #2a3a30;font:700 46px/1 'Chakra Petch'}.r i{font-style:normal;width:64px;color:#8fa096}.r span{flex:1}.r.k{border-color:#ffc850;box-shadow:0 0 36px rgba(255,200,80,.35)}.r.k i{color:#ffc850}.up{color:#baff86}.dn{color:#ff6b74}
.ft{position:absolute;left:90px;right:90px;bottom:62px;display:flex;justify-content:space-between;align-items:center}.lg{font:700 66px/1 'Chakra Petch'}.lg em{font-style:normal;color:#baff86}.lg small{display:block;margin-top:10px;font:600 26px/1 'Chakra Petch';color:#b9c6be}
.cta{background:#baff86;color:#0a1208;padding:20px 30px;font:700 40px/1.1 'Chakra Petch';text-align:center;clip-path:polygon(20px 0,100% 0,calc(100% - 20px) 100%,0 100%)}
.n{position:absolute;left:0;right:0;bottom:22px;text-align:center;font:500 21px/1 'Chakra Petch';color:#93a298}`;
createRoot(document.getElementById('root')!).render(<div className="p"><style>{css}</style><div className="city"><CityScene uid="po" /></div><div className="tint" />
{crew.map(([n, x, y, s]) => <img key={n} className="a crew" src={cut(n)} style={{ left: x, top: y, width: s, height: s }} />)}
<img className="a kev" src={cut('Kevin')} /><div className="fade" />
<h1>THIS IS KEVIN.</h1><h2>He barely trades.<br /><b>He's still beating you.</b></h2>
<div className="sb"><div className="r k"><i>1</i><span>Kevin</span><span className="up" style={{ flex: 'none' }}>+$104.84</span></div><div className="r"><i>2</i><span>You</span><span className="dn" style={{ flex: 'none' }}>−$4,229.05</span></div></div>
<div className="ft"><div className="lg">NULL<em>//</em>OS<small>THE COMPETITIVE TRADING GAME</small></div><div className="cta">CLOSED BETA<br />100 PLACES</div></div>
<div className="n">Play money. Score from a real match in the game, on a simulated market.</div></div>);
