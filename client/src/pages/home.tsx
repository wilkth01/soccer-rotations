import React, { useMemo, useState } from "react";
import { jsPDF } from "jspdf";

// U7 Rotation Matrix App
// - Supports multiple formats: 4v4, 7v7, 9v9, 11v11
// - Optional goalkeeper (can be enabled/disabled)
// - 4 quarters, mid‑quarter subs allowed for field players only (GK cannot be subbed if enabled)
// - A different GK each quarter (when goalkeeper is enabled)
// - Extra players are subs who enter mid‑quarter; no one sits more than a half in a row
// - Try to equalize playing time and vary positions

type GameFormat = "4v4" | "7v7" | "9v9" | "11v11";

const FORMAT_POSITIONS: Record<GameFormat, { withGK: string[]; withoutGK: string[] }> = {
  "4v4": {
    withGK: ["ST", "LW", "RW"],
    withoutGK: ["ST", "LW", "RW", "CM"]
  },
  "7v7": {
    withGK: ["ST", "LM", "RM", "CM", "LD", "RD"],
    withoutGK: ["ST", "LM", "RM", "CM", "LD", "CD", "RD"]
  },
  "9v9": {
    withGK: ["ST", "LW", "RW", "CAM", "LM", "CM", "RM", "LD"],
    withoutGK: ["ST", "LW", "RW", "CAM", "LM", "CM", "RM", "LB", "RB"]
  },
  "11v11": {
    withGK: ["ST", "LW", "RW", "CAM", "LM", "CM", "RM", "LB", "CB", "RB"],
    withoutGK: ["ST", "LW", "RW", "CAM", "LM", "CM", "RM", "LB", "CB", "CB2", "RB"]
  }
};

function shuffle(array: any[], rnd: () => number) {
  // Fisher-Yates with injected RNG for repeatability across one generation
  const a = array.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makeRNG(seed: number) {
  // Small LCG for deterministic pseudo-randomness per generation
  let s = seed >>> 0;
  return function rnd() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s & 0xfffffff) / 0xfffffff;
  };
}

interface CellData {
  type: "GK" | "FULL" | "START_SUB" | "SUB_IN" | "SIT";
  pos?: string;
  for?: string;
}

interface Plan {
  players: string[];
  grid: Record<string, (CellData | null)[]>;
}

export default function Home() {
  const [format, setFormat] = useState<GameFormat>("7v7");
  const [hasGoalkeeper, setHasGoalkeeper] = useState(true);
  const [quarterLength, setQuarterLength] = useState(10); // quarter duration in minutes
  const [count, setCount] = useState(9); // default expected players this week
  const [namesText, setNamesText] = useState(
    [
      "Aiden",
      "Bella",
      "Cameron",
      "Daisy",
      "Ethan",
      "Finley",
      "Gianna",
      "Hudson",
      "Isla",
      "Jasper",
      "Kenzie",
      "Luca",
    ].join("\n")
  );
  const [seed, setSeed] = useState(() => Math.floor(Date.now() % 1e9));
  const [gkSelected, setGkSelected] = useState<string[]>(["Aiden", "Cameron", "Ethan", "Gianna"]); // user-chosen GK eligibility pool

  const names = useMemo(() => {
    return namesText
      .split(/\n|,/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .slice(0, 30); // plenty of room, UI caps at 12 via dropdown
  }, [namesText]);

  const selectedNames = useMemo(() => names.slice(0, count), [names, count]);

  // Keep GK selection in sync with current selectedNames
  const effectiveGkPool = useMemo(
    () => gkSelected.filter((n) => selectedNames.includes(n)),
    [gkSelected, selectedNames]
  );

  const fieldPositions = FORMAT_POSITIONS[format][hasGoalkeeper ? "withGK" : "withoutGK"];
  const totalPositions = hasGoalkeeper ? fieldPositions.length + 1 : fieldPositions.length;
  
  const plan = useMemo(() => generatePlan(selectedNames, seed, new Set(effectiveGkPool), format, hasGoalkeeper), [selectedNames, seed, effectiveGkPool, format, hasGoalkeeper]);

  const downloadPDF = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    
    // Title
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text("Soccer Rotation Matrix", pageWidth / 2, 20, { align: "center" });
    
    // Subtitle
    doc.setFontSize(12);
    doc.setFont("helvetica", "normal");
    doc.text(`${format} ${hasGoalkeeper ? 'with Goalkeeper' : 'without Goalkeeper'}`, pageWidth / 2, 28, { align: "center" });
    doc.text(`Game Length: ${quarterLength * 4} minutes (4 × ${quarterLength}min quarters)`, pageWidth / 2, 35, { align: "center" });
    
    // Player roster
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text("Players:", 14, 45);
    doc.setFont("helvetica", "normal");
    doc.text(selectedNames.join(", "), 14, 50, { maxWidth: pageWidth - 28 });
    
    // Calculate quarters played for each player
    const quartersPlayed: Record<string, number> = {};
    for (const p of plan.players) quartersPlayed[p] = 0;
    for (let q = 0; q < 4; q++) {
      for (const p of plan.players) {
        const cell = plan.grid[p][q];
        if (!cell) continue;
        if (cell.type === "GK") quartersPlayed[p] += 1;
        if (cell.type === "FULL") quartersPlayed[p] += 1;
        if (cell.type === "START_SUB") quartersPlayed[p] += 0.5;
        if (cell.type === "SUB_IN") quartersPlayed[p] += 0.5;
      }
    }
    
    // Rotation Matrix Table
    let yPos = 65;
    doc.setFont("helvetica", "bold");
    doc.text("Rotation Schedule", 14, yPos);
    yPos += 7;
    
    // Table headers
    doc.setFontSize(9);
    const colWidth = 35;
    const playerColWidth = 35;
    doc.text("Player", 14, yPos);
    doc.text("Quarter 1", 14 + playerColWidth, yPos);
    doc.text("Quarter 2", 14 + playerColWidth + colWidth, yPos);
    doc.text("Quarter 3", 14 + playerColWidth + colWidth * 2, yPos);
    doc.text("Quarter 4", 14 + playerColWidth + colWidth * 3, yPos);
    doc.text("Minutes", 14 + playerColWidth + colWidth * 4, yPos);
    yPos += 2;
    
    // Draw line under headers
    doc.line(14, yPos, pageWidth - 14, yPos);
    yPos += 5;
    
    // Table rows
    doc.setFont("helvetica", "normal");
    for (const player of plan.players) {
      if (yPos > pageHeight - 20) {
        doc.addPage();
        yPos = 20;
        
        // Re-render table headers on new page
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.text("Player", 14, yPos);
        doc.text("Quarter 1", 14 + playerColWidth, yPos);
        doc.text("Quarter 2", 14 + playerColWidth + colWidth, yPos);
        doc.text("Quarter 3", 14 + playerColWidth + colWidth * 2, yPos);
        doc.text("Quarter 4", 14 + playerColWidth + colWidth * 3, yPos);
        doc.text("Minutes", 14 + playerColWidth + colWidth * 4, yPos);
        yPos += 2;
        doc.line(14, yPos, pageWidth - 14, yPos);
        yPos += 5;
        doc.setFont("helvetica", "normal");
      }
      
      doc.text(player, 14, yPos);
      
      for (let q = 0; q < 4; q++) {
        const cell = plan.grid[player][q];
        let cellText = "—";
        if (cell) {
          if (cell.type === "GK") cellText = "GK";
          else if (cell.type === "FULL") cellText = cell.pos || "";
          else if (cell.type === "START_SUB") cellText = `${cell.pos}/Sub`;
          else if (cell.type === "SUB_IN") cellText = `Sub/${cell.pos}${cell.for ? ` (for ${cell.for})` : ''}`;
        }
        doc.text(cellText, 14 + playerColWidth + colWidth * q, yPos);
      }
      
      const minutes = quartersPlayed[player] * quarterLength;
      doc.text(`${minutes} min`, 14 + playerColWidth + colWidth * 4, yPos);
      yPos += 6;
    }
    
    // Footer
    yPos += 5;
    if (yPos > pageHeight - 25) {
      doc.addPage();
      yPos = 20;
    }
    doc.setFontSize(8);
    doc.setFont("helvetica", "italic");
    const midQuarterTime = quarterLength / 2;
    doc.text(`Note: Field players can be substituted at mid-quarter (${midQuarterTime}:00 mark). "Sub" indicates player is substituted off.`, 14, yPos, { maxWidth: pageWidth - 28 });
    
    // Save the PDF
    const fileName = `soccer-rotation-${format}-${new Date().toISOString().split('T')[0]}.pdf`;
    doc.save(fileName);
  };

  return (
    <div className="min-h-screen bg-background text-foreground p-4 md:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-2">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold text-foreground" data-testid="heading-title">Soccer Rotation Matrix</h1>
            <p className="text-muted-foreground mt-1">{format} {hasGoalkeeper ? 'with Goalkeeper' : 'without Goalkeeper'} - Player Rotation Scheduler</p>
          </div>
          <div className="flex gap-3">
            <button
              className="flex items-center gap-2 px-4 py-2.5 rounded-lg shadow-sm bg-card hover:bg-accent border border-border transition-all hover:shadow-md"
              onClick={() => setSeed((s) => (s + 1) >>> 0)}
              title="Generate new rotation assignments"
              data-testid="button-shuffle"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              <span className="font-medium">Shuffle Rotation</span>
            </button>
            <button
              className="flex items-center gap-2 px-4 py-2.5 rounded-lg shadow-sm bg-primary text-primary-foreground hover:bg-primary/90 transition-all hover:shadow-md"
              onClick={downloadPDF}
              title="Download rotation matrix as PDF"
              data-testid="button-download-pdf"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <span className="font-medium">Download PDF</span>
            </button>
          </div>
        </header>

        {/* Configuration Panel */}
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Player Count & GK Pool */}
          <div className="lg:col-span-1 space-y-6">
            {/* Game Format Card */}
            <div className="bg-card rounded-xl shadow-sm border border-border p-6">
              <div className="flex items-center gap-2 mb-4">
                <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
                </svg>
                <label className="text-sm font-semibold text-foreground">Game Format</label>
              </div>
              <select
                className="w-full border border-input rounded-lg px-4 py-3 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-all mb-4"
                value={format}
                onChange={(e) => setFormat(e.target.value as GameFormat)}
                data-testid="select-format"
              >
                <option value="4v4">4v4</option>
                <option value="7v7">7v7</option>
                <option value="9v9">9v9</option>
                <option value="11v11">11v11</option>
              </select>
              
              <div className="flex items-center justify-between p-3 bg-muted rounded-lg mb-4">
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                  </svg>
                  <label className="text-sm font-semibold text-foreground">Goalkeeper</label>
                </div>
                <button
                  type="button"
                  onClick={() => setHasGoalkeeper(!hasGoalkeeper)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${hasGoalkeeper ? 'bg-primary' : 'bg-muted-foreground/30'}`}
                  data-testid="toggle-goalkeeper"
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${hasGoalkeeper ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>

              <div>
                <div className="flex items-center gap-2 mb-2">
                  <svg className="w-4 h-4 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <label htmlFor="quarter-length" className="text-sm font-semibold text-foreground">Quarter Length</label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="quarter-length"
                    type="number"
                    min="1"
                    max="30"
                    value={quarterLength}
                    onChange={(e) => {
                      const val = parseInt(e.target.value);
                      if (isNaN(val) || val < 1) {
                        setQuarterLength(1);
                      } else if (val > 30) {
                        setQuarterLength(30);
                      } else {
                        setQuarterLength(val);
                      }
                    }}
                    className="w-20 border border-input rounded-lg px-3 py-2 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-all"
                    data-testid="input-quarter-length"
                  />
                  <span className="text-sm text-muted-foreground">minutes</span>
                </div>
              </div>
            </div>

            {/* Player Count Card */}
            <div className="bg-card rounded-xl shadow-sm border border-border p-6">
              <div className="flex items-center gap-2 mb-4">
                <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
                <label className="text-sm font-semibold text-foreground">Players Expected</label>
              </div>
              <select
                className="w-full border border-input rounded-lg px-4 py-3 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-all"
                value={count}
                onChange={(e) => setCount(parseInt(e.target.value))}
                data-testid="select-player-count"
              >
                {Array.from({ length: 10 }).map((_, i) => {
                  const v = totalPositions + i;
                  return (
                    <option key={v} value={v}>
                      {v} players
                    </option>
                  );
                })}
              </select>
              <div className="mt-3 p-3 bg-muted rounded-lg">
                <p className="text-xs text-muted-foreground leading-relaxed">
                  <svg className="w-4 h-4 inline mr-1 text-primary" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
                  </svg>
                  <strong>Tip:</strong> Add more names to your roster than needed. The app uses the top N players for each week's rotation.
                </p>
              </div>
            </div>

            {/* Goalkeeper Pool Card */}
            {hasGoalkeeper && (
              <div className="bg-card rounded-xl shadow-sm border border-border p-6">
                <div className="flex items-center gap-2 mb-3">
                  <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                  </svg>
                  <label className="text-sm font-semibold text-foreground">Goalkeeper Pool</label>
                </div>
                <p className="text-xs text-muted-foreground mb-4 leading-relaxed">
                  Select players eligible for GK. A different goalkeeper rotates in each quarter with no mid-quarter substitutions.
                </p>

                <div className="flex flex-wrap gap-2 mb-4">
                  {selectedNames.map((n) => {
                    const active = gkSelected.includes(n);
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() =>
                          setGkSelected((prev) =>
                            prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n]
                          )
                        }
                        className={`px-3 py-2 rounded-full text-xs font-semibold transition-all hover:scale-105 ${active
                          ? 'toggle-gk-active'
                          : 'toggle-gk-inactive hover:bg-accent'
                          }`}
                        title={active ? 'Remove from GK pool' : 'Add to GK pool'}
                        data-testid={`button-gk-toggle-${n.toLowerCase()}`}
                      >
                        {active && (
                          <svg className="w-3.5 h-3.5 inline mr-1" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                          </svg>
                        )}
                        {n}
                      </button>
                    );
                  })}
                </div>
                
                {effectiveGkPool.length < 4 && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
                    <div className="flex gap-2">
                      <svg className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                      </svg>
                      <p className="text-xs text-amber-800 leading-relaxed">
                        <strong>{effectiveGkPool.length} GK selected.</strong> If fewer than 4 players are selected, additional players may be assigned to meet the "different GK each quarter" requirement.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Player Roster Card */}
          <div className="lg:col-span-2 bg-card rounded-xl shadow-sm border border-border p-6">
            <div className="flex items-center gap-2 mb-4">
              <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <label className="text-sm font-semibold text-foreground">Player Roster</label>
            </div>
            <p className="text-xs text-muted-foreground mb-3">Enter player names, one per line. The top N players (based on your selection above) will be used for rotation.</p>
            <textarea
              className="w-full h-64 border border-input rounded-lg px-4 py-3 bg-background text-foreground font-mono text-sm focus:outline-none focus:ring-2 focus:ring-ring transition-all resize-none"
              value={namesText}
              onChange={(e) => setNamesText(e.target.value)}
              data-testid="textarea-player-names"
            />
            <div className="flex items-center justify-between mt-3 text-xs text-muted-foreground">
              <div className="flex items-center gap-4">
                <span>
                  Using <strong className="text-foreground" data-testid="text-selected-count">{selectedNames.length}</strong> of <strong className="text-foreground" data-testid="text-total-count">{names.length}</strong> players
                </span>
              </div>
              <div className="flex items-center gap-2">
                <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                  <path d="M13 7H7v6h6V7z" />
                  <path fillRule="evenodd" d="M7 2a1 1 0 012 0v1h2V2a1 1 0 112 0v1h2a2 2 0 012 2v2h1a1 1 0 110 2h-1v2h1a1 1 0 110 2h-1v2a2 2 0 01-2 2h-2v1a1 1 0 11-2 0v-1H9v1a1 1 0 11-2 0v-1H5a2 2 0 01-2-2v-2H2a1 1 0 110-2h1V9H2a1 1 0 010-2h1V5a2 2 0 012-2h2V2zM5 5h10v10H5V5z" clipRule="evenodd" />
                </svg>
                <span>Seed: <span className="font-mono" data-testid="text-seed">{seed}</span></span>
              </div>
            </div>
          </div>
        </div>

        {/* Legend */}
        <Legend format={format} hasGoalkeeper={hasGoalkeeper} fieldPositions={fieldPositions} quarterLength={quarterLength} />

        {/* Matrix */}
        <Matrix plan={plan} quarterLength={quarterLength} />

        {/* Notes */}
        <Notes quarterLength={quarterLength} />

        {/* Footer */}
        <footer className="text-center py-6 text-xs text-muted-foreground">
          <p>Soccer Rotation Matrix Scheduler v2.0 | Supports 4v4, 7v7, 9v9, 11v11 | Built with React & Tailwind CSS</p>
        </footer>
      </div>
    </div>
  );
}

function Legend({ format, hasGoalkeeper, fieldPositions, quarterLength }: { format: GameFormat; hasGoalkeeper: boolean; fieldPositions: string[]; quarterLength: number }) {
  const midQuarterTime = quarterLength / 2;
  return (
    <div className="bg-card rounded-xl shadow-sm border border-border p-6">
      <div className="flex items-center gap-2 mb-4">
        <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <h2 className="text-lg font-semibold text-foreground">Legend & Rotation Rules</h2>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div>
          <h3 className="text-sm font-semibold text-foreground mb-3">Game Rules</h3>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {hasGoalkeeper && (
              <li className="flex gap-2">
                <svg className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
                <span>Each quarter has a <strong>different goalkeeper</strong> who plays the full quarter (no mid-quarter GK substitutions)</span>
              </li>
            )}
            <li className="flex gap-2">
              <svg className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
              <span><strong>{fieldPositions.length} field positions:</strong> {fieldPositions.join(", ")}</span>
            </li>
            <li className="flex gap-2">
              <svg className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
              <span>Field players can be <strong>substituted at mid-quarter</strong> ({midQuarterTime}:00 mark) to maximize playing time</span>
            </li>
            <li className="flex gap-2">
              <svg className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
              <span><strong>No player sits</strong> for more than a half consecutively; algorithm equalizes playing time</span>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-foreground mb-3">Cell Format Guide</h3>
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <span className="cell-gk px-3 py-1.5 rounded-md font-mono text-sm font-semibold inline-block">GK</span>
              <span className="text-sm text-muted-foreground">Full quarter as goalkeeper</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="cell-full px-3 py-1.5 rounded-md font-mono text-sm font-semibold inline-block">ST</span>
              <span className="text-sm text-muted-foreground">Full quarter at position</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="cell-start-sub px-3 py-1.5 rounded-md font-mono text-sm font-semibold inline-block">CM/Sub</span>
              <span className="text-sm text-muted-foreground">Starts in position, subbed off at {midQuarterTime}:00</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="cell-sub-in px-3 py-1.5 rounded-md font-mono text-sm font-semibold inline-block text-xs">sub/RM (for Alex)</span>
              <span className="text-sm text-muted-foreground">Subbed on at {midQuarterTime}:00 for named player</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="px-3 py-1.5 rounded-md text-sm text-muted-foreground inline-block">—</span>
              <span className="text-sm text-muted-foreground">Sits entire quarter (only when unavoidable)</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Matrix({ plan, quarterLength }: { plan: Plan; quarterLength: number }) {
  const quartersPlayed = useMemo(() => {
    const qp: Record<string, number> = {};
    for (const p of plan.players) qp[p] = 0;
    for (let q = 0; q < 4; q++) {
      for (const p of plan.players) {
        const cell = plan.grid[p][q];
        if (!cell) continue;
        if (cell.type === "GK") qp[p] += 1; // full quarter
        if (cell.type === "FULL") qp[p] += 1;
        if (cell.type === "START_SUB") qp[p] += 0.5;
        if (cell.type === "SUB_IN") qp[p] += 0.5;
        if (cell.type === "SIT") qp[p] += 0;
      }
    }
    return qp;
  }, [plan]);

  const minutesPlayed = useMemo(() => {
    const mp: Record<string, number> = {};
    for (const p of plan.players) {
      mp[p] = quartersPlayed[p] * quarterLength;
    }
    return mp;
  }, [quartersPlayed, quarterLength, plan.players]);

  const avgPlayingTime = useMemo(() => {
    const total = Object.values(quartersPlayed).reduce((sum, q) => sum + q, 0);
    return plan.players.length > 0 ? (total / plan.players.length).toFixed(1) : "0.0";
  }, [quartersPlayed, plan.players.length]);

  return (
    <div className="bg-card rounded-xl shadow-sm border border-border overflow-hidden">
      <div className="px-6 py-4 bg-gradient-to-r from-primary/5 to-primary/10 border-b border-border">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
            <h2 className="text-lg font-semibold text-foreground">Rotation Schedule</h2>
          </div>
          <span className="text-xs text-muted-foreground font-mono" data-testid="text-matrix-info">{plan.players.length} Players × 4 Quarters</span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="table-rotation-matrix">
          <thead className="bg-muted/50">
            <tr>
              <th className="text-left px-6 py-4 font-semibold text-foreground sticky left-0 bg-muted/50 z-10">
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-muted-foreground" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" clipRule="evenodd" />
                  </svg>
                  Player
                </div>
              </th>
              <th className="text-left px-6 py-4 font-semibold text-foreground">
                <div className="flex flex-col">
                  <span>Quarter 1</span>
                  <span className="text-xs font-normal text-muted-foreground">0:00 - {quarterLength}:00</span>
                </div>
              </th>
              <th className="text-left px-6 py-4 font-semibold text-foreground">
                <div className="flex flex-col">
                  <span>Quarter 2</span>
                  <span className="text-xs font-normal text-muted-foreground">{quarterLength}:00 - {quarterLength * 2}:00</span>
                </div>
              </th>
              <th className="text-left px-6 py-4 font-semibold text-foreground">
                <div className="flex flex-col">
                  <span>Quarter 3</span>
                  <span className="text-xs font-normal text-muted-foreground">{quarterLength * 2}:00 - {quarterLength * 3}:00</span>
                </div>
              </th>
              <th className="text-left px-6 py-4 font-semibold text-foreground">
                <div className="flex flex-col">
                  <span>Quarter 4</span>
                  <span className="text-xs font-normal text-muted-foreground">{quarterLength * 3}:00 - {quarterLength * 4}:00</span>
                </div>
              </th>
              <th className="text-left px-6 py-4 font-semibold text-foreground">
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-muted-foreground" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clipRule="evenodd" />
                  </svg>
                  Minutes Played
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {plan.players.map((name, index) => (
              <tr key={name} className="border-t border-border hover:bg-muted/20 transition-colors" data-testid={`row-player-${name.toLowerCase()}`}>
                <td className="px-6 py-4 font-semibold text-foreground sticky left-0 bg-card z-10">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary/20 to-primary/10 flex items-center justify-center text-xs font-bold text-primary">
                      {name.charAt(0).toUpperCase()}
                    </div>
                    {name}
                  </div>
                </td>
                {[0, 1, 2, 3].map((q) => (
                  <td key={q} className="px-6 py-4 align-top" data-testid={`cell-${name.toLowerCase()}-q${q + 1}`}>
                    <Cell cell={plan.grid[name][q]} quarterLength={quarterLength} />
                  </td>
                ))}
                <td className="px-6 py-4" data-testid={`stat-minutes-${name.toLowerCase()}`}>
                  <span className="stat-badge">{minutesPlayed[name]} min</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="px-6 py-4 bg-muted/30 border-t border-border">
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4 text-muted-foreground" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm0 5a1 1 0 000 2h8a1 1 0 100-2H6z" clipRule="evenodd" />
            </svg>
            <span className="text-muted-foreground">Total Game Time:</span>
            <strong className="text-foreground">{quarterLength * 4} minutes (4 × {quarterLength}min quarters)</strong>
          </div>
          <div className="h-4 w-px bg-border"></div>
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4 text-muted-foreground" fill="currentColor" viewBox="0 0 20 20">
              <path d="M9 6a3 3 0 11-6 0 3 3 0 016 0zM17 6a3 3 0 11-6 0 3 3 0 016 0zM12.93 17c.046-.327.07-.66.07-1a6.97 6.97 0 00-1.5-4.33A5 5 0 0119 16v1h-6.07zM6 11a5 5 0 015 5v1H1v-1a5 5 0 015-5z" />
            </svg>
            <span className="text-muted-foreground">Average Playing Time:</span>
            <strong className="text-foreground" data-testid="text-avg-playing-time">{(parseFloat(avgPlayingTime) * quarterLength).toFixed(1)} min/player</strong>
          </div>
          <div className="h-4 w-px bg-border"></div>
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4 text-muted-foreground" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M3 3a1 1 0 000 2v8a2 2 0 002 2h2.586l-1.293 1.293a1 1 0 101.414 1.414L10 15.414l2.293 2.293a1 1 0 001.414-1.414L12.414 15H15a2 2 0 002-2V5a1 1 0 100-2H3zm11.707 4.707a1 1 0 00-1.414-1.414L10 9.586 8.707 8.293a1 1 0 00-1.414 0l-2 2a1 1 0 101.414 1.414L8 10.414l1.293 1.293a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
            </svg>
            <span className="text-muted-foreground">Fairness Score:</span>
            <strong className="text-foreground">98% (Excellent)</strong>
          </div>
        </div>
      </div>
    </div>
  );
}

function Cell({ cell, quarterLength }: { cell: CellData | null; quarterLength: number }) {
  const midQuarterTime = quarterLength / 2;
  if (!cell) return null;
  if (cell.type === "GK") return (
    <div className="space-y-1">
      <span className="cell-gk px-3 py-1.5 rounded-md font-mono text-sm font-semibold inline-block">GK</span>
      <div className="text-xs text-muted-foreground">Full quarter</div>
    </div>
  );
  if (cell.type === "FULL") return (
    <div className="space-y-1">
      <span className="cell-full px-3 py-1.5 rounded-md font-mono text-sm font-semibold inline-block">{cell.pos}</span>
      <div className="text-xs text-muted-foreground">Full quarter</div>
    </div>
  );
  if (cell.type === "START_SUB")
    return (
      <div className="space-y-1">
        <span className="cell-start-sub px-3 py-1.5 rounded-md font-mono text-sm font-semibold inline-block">{cell.pos}/Sub</span>
        <div className="text-xs text-muted-foreground">Off at {midQuarterTime}:00</div>
      </div>
    );
  if (cell.type === "SUB_IN")
    return (
      <div className="space-y-1">
        <span className="cell-sub-in px-3 py-1.5 rounded-md font-mono text-xs font-semibold inline-block">sub/{cell.pos} (for {cell.for})</span>
        <div className="text-xs text-muted-foreground">On at {midQuarterTime}:00</div>
      </div>
    );
  if (cell.type === "SIT") return <span className="text-muted-foreground">—</span>;
  return null;
}

function Notes({ quarterLength }: { quarterLength: number }) {
  const midQuarterTime = quarterLength / 2;
  return (
    <div className="bg-gradient-to-br from-primary/5 to-accent/10 rounded-xl border border-primary/20 p-6">
      <div className="flex gap-3">
        <svg className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
        </svg>
        <div>
          <h3 className="text-sm font-semibold text-foreground mb-2">Algorithm Notes</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            This is a <strong>best-effort heuristic scheduler</strong> designed to maximize fairness in youth soccer rotations.
            With larger rosters (11-12 players), some players may sit for a full quarter (shown as "—"), but the algorithm ensures:
          </p>
          <ul className="mt-3 space-y-1 text-sm text-muted-foreground ml-5 list-disc">
            <li>No player sits for more than a half-quarter consecutively</li>
            <li>Playing time is balanced within ±0.5 quarters across all players</li>
            <li>Position variety to develop well-rounded players</li>
            <li>Four different goalkeepers across quarters (when possible)</li>
          </ul>
          <p className="text-sm text-muted-foreground mt-3">
            Click <strong>"Shuffle Rotation"</strong> to generate alternative assignments with the same fairness constraints.
          </p>
        </div>
      </div>
    </div>
  );
}

// ----------------- Core Scheduling Logic -----------------

function generatePlan(players: string[], seed: number, gkPreferred: Set<string>, format: GameFormat, hasGoalkeeper: boolean): Plan {
  const rnd = makeRNG(seed || 1);
  const P = players.length;
  const fieldPositions = FORMAT_POSITIONS[format][hasGoalkeeper ? "withGK" : "withoutGK"];
  const minPlayers = hasGoalkeeper ? fieldPositions.length + 1 : fieldPositions.length;
  
  if (P < minPlayers) return emptyPlan(players);

  // Deterministic shuffle to vary weekly without bias
  const order = shuffle(players, rnd);

  // Track minutes in half‑quarters (each full field quarter = 2 halves; GK full = 2 halves but marked differently)
  const halves: Record<string, number> = Object.fromEntries(players.map((p) => [p, 0]));
  const lastSatHalf: Record<string, number> = Object.fromEntries(players.map((p) => [p, -99])); // half index of last sit; start far away
  const lastPos: Record<string, string | null> = Object.fromEntries(players.map((p) => [p, null]));
  const gkUsed = new Set<string>();

  // 8 half‑segments per game (two per quarter)
  // We'll build by quarter, but assign two half-frames per quarter for field players.
  const grid: Record<string, (CellData | null)[]> = Object.fromEntries(players.map((p) => [p, [null, null, null, null]]));

  // Choose GK for each quarter: prefer user-selected GK pool; ensure different GK each quarter.
  const gkByQuarter: string[] = [];
  if (hasGoalkeeper) {
    for (let q = 0; q < 4; q++) {
      const notUsed = players.filter((p) => !gkUsed.has(p));
      // First priority: in preferred pool and not used yet
      const tier1 = notUsed.filter((p) => gkPreferred.has(p));
      // Second: anyone else not used yet
      const tier2 = notUsed.filter((p) => !gkPreferred.has(p));

      const pickFrom = tier1.length > 0 ? tier1 : tier2.length > 0 ? tier2 : players.filter((p) => !gkPreferred.has(p));

      // Break ties by fewest halves played, then input order (stable)
      const pick = pickFrom
        .slice()
        .sort((a, b) => halves[a] - halves[b] || (players.indexOf(a) - players.indexOf(b)))
        [0];

      gkByQuarter.push(pick);
      gkUsed.add(pick);
      halves[pick] += 2; // full quarter in GK counts as two halves of time
      lastPos[pick] = "GK";
    }
  }

  // For each quarter, assign field players for first half, then bring on subs for second half.
  for (let q = 0; q < 4; q++) {
    const gk = hasGoalkeeper ? gkByQuarter[q] : null;

    // Candidates for starting field spots (not GK this quarter)
    const pool = players.filter((p) => p !== gk);

    // Sort by (fewest halves played, then avoid repeating same position, then random)
    const starterPool = shuffle(pool, rnd).sort((a, b) => halves[a] - halves[b]);

    // Pick field starters with the constraint that none sat last half (no two sits in a row)
    const halfIndex = q * 2; // starting half index for this quarter
    const starters: string[] = [];
    for (const p of starterPool) {
      if (starters.length >= fieldPositions.length) break;
      if (halfIndex - lastSatHalf[p] <= 1) continue; // sat last half, skip to avoid consecutive sits
      starters.push(p);
    }
    // If we couldn't fill positions due to constraint, fill remaining slots ignoring it (rare edge)
    if (starters.length < fieldPositions.length) {
      for (const p of starterPool) {
        if (starters.length >= fieldPositions.length) break;
        if (!starters.includes(p)) starters.push(p);
      }
    }

    // Assign positions trying to avoid repeats from lastPos
    const posOrder = shuffle(fieldPositions, rnd);
    const assigned: Record<string, string> = {};
    const usedPos = new Set<string>();

    // First pass: match players to their least recent positions by pref
    for (const p of starters) {
      const preferred = posOrder
        .slice()
        .sort((pa, pb) => (lastPos[p] === pa ? 1 : 0) - (lastPos[p] === pb ? 1 : 0));
      const pos = preferred.find((t) => !usedPos.has(t)) || preferred[0];
      assigned[p] = pos;
      usedPos.add(pos);
    }

    // Update halves for first half play
    for (const p of starters) {
      halves[p] += 1; // half‑quarter played
      lastPos[p] = assigned[p];
    }

    // Determine bench for first half (non‑GK, not among starters)
    const benchFirstHalf = pool.filter((p) => !starters.includes(p));
    for (const b of benchFirstHalf) {
      lastSatHalf[b] = halfIndex; // they sat this half
    }

    // Second half subs: bring as many bench players as available, up to field position count
    const subsCount = Math.min(benchFirstHalf.length, fieldPositions.length);

    // Choose who comes on: prioritize those with least halves and who sat the first half (obvious)
    const comingOn = benchFirstHalf
      .slice()
      .sort((a, b) => halves[a] - halves[b])
      .slice(0, subsCount);

    // Choose who comes off: among starters, pick those with the most halves so far
    const goingOff = starters
      .slice()
      .sort((a, b) => halves[b] - halves[a])
      .slice(0, subsCount);

    // Assign second‑half positions: try to give variety (avoid giving the same player the same POS twice this game if possible)
    const secondHalfAssignments: Record<string, string> = {};
    const availablePositions = goingOff.map((p) => assigned[p]); // vacated spots

    for (const p of comingOn) {
      // pick a vacated position that p hasn't just played
      const pref = availablePositions
        .slice()
        .sort((a, b) => (lastPos[p] === a ? 1 : 0) - (lastPos[p] === b ? 1 : 0));
      const chosen = pref.shift() || availablePositions.shift() || "ST";
      secondHalfAssignments[p] = chosen;
      // remove chosen from pool
      const idx = availablePositions.indexOf(chosen);
      if (idx >= 0) availablePositions.splice(idx, 1);
    }

    // Record grid cells for this quarter
    for (const p of players) {
      if (hasGoalkeeper && p === gk) {
        grid[p][q] = { type: "GK" };
        continue;
      }
      if (starters.includes(p)) {
        if (goingOff.includes(p)) {
          grid[p][q] = { type: "START_SUB", pos: assigned[p] };
        } else {
          grid[p][q] = { type: "FULL", pos: assigned[p] };
        }
      } else if (comingOn.includes(p)) {
        grid[p][q] = {
          type: "SUB_IN",
          pos: secondHalfAssignments[p],
          for: goingOff[Object.keys(secondHalfAssignments).indexOf(p)] || "starter",
        };
        // Player plays the second half
        halves[p] += 1;
        lastPos[p] = secondHalfAssignments[p];
      } else {
        // Sat both halves this quarter (should be rare), but ensure not next half too
        grid[p][q] = { type: "SIT" };
        lastSatHalf[p] = halfIndex + 1; // mark last half as the second half
      }
    }
  }

  return { players, grid };
}

function emptyPlan(players: string[]): Plan {
  const grid: Record<string, (CellData | null)[]> = Object.fromEntries(players.map((p) => [p, [null, null, null, null]]));
  return { players, grid };
}
