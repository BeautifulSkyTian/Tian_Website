-- Stable fixture IDs. Re-running never overwrites an existing identity or draft.
with input as (
  select * from jsonb_to_recordset($seed$
[
  {
    "kind": "projects",
    "slug": "orion",
    "title": "ORION",
    "project_date": "2026-09-01",
    "description": "ORION breaks a research question into browser tasks, delegates them to AI agents, and combines their verified findings. I built the browser agent and the logic for replaying successful workflows.",
    "technologies": [
      "Python",
      "OpenAI API",
      "Playwright",
      "Steel",
      "FastAPI"
    ],
    "display_order": 0,
    "project_url": "https://devpost.com/software/orion-x3scol",
    "project_link_label": "Devpost",
    "id": "74fa299d-cf85-4353-8b78-24e221c02100"
  },
  {
    "kind": "projects",
    "slug": "ai-chat",
    "title": "Personal AI Chat System",
    "project_date": "2026-06-01",
    "description": "I built and deployed a full-stack chatbot that saves conversations. It extracts preferences from earlier chats and recalls relevant details when you start a new conversation.",
    "technologies": [
      "FastAPI",
      "Gemini API",
      "SQLite",
      "React"
    ],
    "display_order": 1,
    "github_url": "https://github.com/BeautifulSkyTian/AI-Learning-Journey",
    "id": "74fa299d-cf85-4353-8b78-24e221c02101"
  },
  {
    "kind": "projects",
    "slug": "foodgie",
    "title": "FoodGie",
    "project_date": "2025-10-01",
    "description": "Our team built an app that turns food photos into an inventory. It estimates quantities and expiration dates, then recommends meals based on what you have.",
    "technologies": [
      "Gemini API",
      "Flask",
      "Prompt Engineering",
      "JSONBin"
    ],
    "display_order": 2,
    "award": "Best Use of Gemini API at NewHacks",
    "project_url": "https://devpost.com/software/foodge",
    "project_link_label": "Devpost",
    "id": "74fa299d-cf85-4353-8b78-24e221c02102"
  },
  {
    "kind": "projects",
    "slug": "playlistify",
    "title": "Playlistify",
    "project_date": "2026-03-01",
    "description": "Pick a few songs to start a personalized playlist. Playlistify builds a graph of similar tracks, weighting connections by genre, energy, and popularity to find recommendations.",
    "technologies": [
      "Python",
      "NumPy",
      "Tkinter",
      "NetworkX",
      "Plotly"
    ],
    "display_order": 3,
    "github_url": "https://github.com/cchryx/Playlistify",
    "id": "74fa299d-cf85-4353-8b78-24e221c02103"
  },
  {
    "kind": "experiences",
    "organization": "GenAI Genesis",
    "role": "Software Engineer",
    "location": "Toronto, ON",
    "description": "I build backend features for the hackathon platform using TypeScript, Next.js, and Supabase. I work with designers and developers to turn interface prototypes into working features.",
    "technologies": [
      "TypeScript",
      "Next.js",
      "Supabase"
    ],
    "start_date": "2026-10-01",
    "display_order": 0,
    "id": "74fa299d-cf85-4353-8b78-24e221c02104"
  }
]
$seed$::jsonb) as s(id uuid,kind text,slug text,title text,description text,technologies text[],
  project_date date,display_order int,award text,project_url text,project_link_label text,github_url text,
  organization text,role text,location text,start_date date)
), created as (
  insert into public.entries(id,kind,slug,published_at) select id,kind,slug,now() from input
  on conflict do nothing returning id
)
insert into public.entry_versions(entry_id,kind,version_kind,revision,title,description,technologies,
  project_date,display_order,award,project_url,project_link_label,github_url,organization,role,location,start_date)
select id,kind,k,1,title,description,technologies,project_date,display_order,award,project_url,
  project_link_label,github_url,organization,role,location,start_date
from input join created using(id) cross join unnest(array['draft','published']) k;
