import { Apple, Carrot, Check, Globe, Leaf, ListChecks, Music2, ScanLine, Sparkles, Star } from "lucide-react";

import "./previews.css";

function Orion() {
  return (
    <div className="mock-window research">
      <b><Globe/> Compare Toronto study spaces</b>
      <div><Check/>Plan the search</div>
      <div><Check/>Check library hours and seating</div>
      <div><ListChecks/>Summary · 3 options compared</div>
    </div>
  );
}

function Chat() {
  return (
    <div className="mock-window chat">
      <b><Sparkles/> New conversation</b>
      <p>Help me review recursion.</p>
      <span><Star/> Remembered preference · Python</span>
      <p>Let’s trace a small Python function together.</p>
    </div>
  );
}

function Food() {
  return (
    <div className="mock-window groceries">
      <b><ScanLine/> Food detected</b>
      <div><Apple/> Apples <span>3 items</span></div>
      <div><Carrot/> Carrots <span>2 items</span></div>
      <div><Leaf/> Spinach <span>1 bunch</span></div>
    </div>
  );
}

function Playlist() {
  return (
    <div className="mock-window playlist">
      <b><Music2/> Similar tracks</b>
      <svg viewBox="0 0 240 106" fill="#f8c570">
        <path d="M30 41 86 18 123 49 185 12 215 48 176 89 123 49 76 93 30 41 123 49 215 48 M86 18 76 93 176 89 185 12"
          fill="none" stroke="#a99cbd" strokeWidth="1.5"/>
        <circle cx="123" cy="49" r="17"/>
        {[[30,41],[86,18],[185,12],[215,48],[176,89],[76,93]].map(([x,y],i) =>
          <circle key={x} cx={x} cy={y} r={i % 2 ? 8 : 11} fill={i % 2 ? "#c2acf9" : "#ff9986"}/>
        )}
      </svg>
      <span>Seed song</span> · Connected recommendations
    </div>
  );
}

const mockups: Record<string,React.ComponentType> = { orion: Orion, "ai-chat": Chat, foodgie: Food, playlistify: Playlist };

export function Preview({ id }: { id: string }) {
  if (!Object.hasOwn(mockups,id)) return <div className="preview placeholder" aria-hidden="true">✦</div>;
  const Mockup = mockups[id];
  return (
    <div className={"preview " + id} role="img" aria-label="Illustrative interface mockup">
      <Mockup/>
      <small>Mockup</small>
    </div>
  );
}
