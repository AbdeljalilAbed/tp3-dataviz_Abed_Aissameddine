const annees = ["2009", "2011", "2013", "2015", "2017", "2019", "2021"];
const svg = d3.select("#carte");
const tooltip = d3.select("#tooltip");
const projection = d3.geoConicConformal()
  .center([2.454071, 46.279229])
  .scale(2800)
  .translate([300, 280]);
const path = d3.geoPath(projection);
const color = d3.scaleSequential(d3.interpolateYlGnBu);
const format = n => n.toLocaleString("fr-FR", { maximumFractionDigits: 0 });
let geo, lignes;

// Première colonne présente parmi plusieurs noms possibles
function trouver(colonnes, noms) {
  const c = noms.find(n => colonnes.includes(n));
  if (!c) throw new Error(`Colonne ${noms[0]} introuvable. Colonnes du CSV : ${colonnes.join(", ")}`);
  return c;
}

async function charger() {
  const [json, texte] = await Promise.all([
    d3.json("https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/departements-version-simplifiee.geojson"),
    d3.text("dechets.csv")
  ]);
  const propre = texte.replace(/^\uFEFF/, "");
  const entete = propre.split("\n")[0];
  const data = d3.dsvFormat(entete.includes(";") ? ";" : ",").parse(propre);

  const cDept = trouver(data.columns, ["C_DEPT", "DEPARTEMENT", "Code département", "code_departement"]);
  const cType = trouver(data.columns, ["L_TYP_REG_DECHET"]);
  const cAnnee = trouver(data.columns, ["ANNEE", "Annee", "annee"]);
  const cTonnage = trouver(data.columns, ["TONNAGE_T", "TONNAGE_DMA", "Tonnage"]);

  lignes = data.map(d => ({
    dept: d[cDept].trim().padStart(2, "0"),
    type: d[cType].trim(),
    annee: d[cAnnee].trim().slice(0, 4),
    tonnage: parseFloat(d[cTonnage].replace(/\s/g, "").replace(",", "."))
  })).filter(d => !isNaN(d.tonnage));
  geo = json;

  const types = [...new Set(lignes.map(d => d.type))].sort();
  d3.select("#type")
    .on("change", function () { preparer(this.value); })
    .selectAll("option").data(types).join("option").text(d => d);
  const defaut = types.find(t => /DEEE|D3E|[ée]lectri/i.test(t)) || types[0];
  d3.select("#type").property("value", defaut);

  d3.select("#message").text("");
  preparer(defaut);
}

// Jointure : un dictionnaire { année: tonnage } par département
function preparer(type) {
  const filtre = lignes.filter(d => d.type === type);
  const parDept = d3.rollup(filtre, v => d3.sum(v, d => d.tonnage), d => d.dept, d => d.annee);
  geo.features.forEach(f => {
    f.properties.valeursParAnnee = Object.fromEntries(parDept.get(f.properties.code) || []);
  });
  // Domaine commun à toutes les années, pour que les couleurs soient comparables
  const valeurs = geo.features.flatMap(f => Object.values(f.properties.valeursParAnnee));
  color.domain(d3.extent(valeurs));
  dessinerLegende();
  drawMap(annees[d3.select("#slider").property("value")]);
}

function drawMap(annee) {
  tooltip.style("opacity", 0);
  svg.selectAll("path")
    .data(geo.features, d => d.properties.code)
    .join(enter => enter.append("path").attr("class", "dept").attr("d", path).attr("fill", "#ccc"))
    .on("mouseover", (event, d) => {
      const v = d.properties.valeursParAnnee[annee];
      tooltip.style("opacity", 1)
        .html(`<strong>${d.properties.nom} (${d.properties.code})</strong><br>${v == null ? "Pas de donnée" : format(v) + " t"}`);
    })
    .on("mousemove", event => {
      tooltip.style("left", event.pageX + 10 + "px").style("top", event.pageY - 15 + "px");
    })
    .on("mouseout", () => tooltip.style("opacity", 0))
    .transition().duration(400)
    .attr("fill", d => {
      const v = d.properties.valeursParAnnee[annee];
      return v == null ? "#ccc" : color(v);
    });
}

function dessinerLegende() {
  const leg = d3.select("#legende");
  leg.selectAll("*").remove();
  const [min, max] = color.domain();
  d3.range(100).forEach(i => leg.append("rect")
    .attr("x", 20 + i * 3).attr("y", 5).attr("width", 3.5).attr("height", 14)
    .attr("fill", color(min + (max - min) * i / 99)));
  leg.append("text").attr("x", 20).attr("y", 36).attr("font-size", 12).text(format(min) + " t");
  leg.append("text").attr("x", 320).attr("y", 36).attr("font-size", 12).attr("text-anchor", "end").text(format(max) + " t");
}

d3.select("#slider").on("input", function () {
  const annee = annees[this.value];
  d3.select("#annee-label").text(annee);
  if (geo) drawMap(annee);
});

charger().catch(e => d3.select("#message").text("Erreur : " + e.message));
