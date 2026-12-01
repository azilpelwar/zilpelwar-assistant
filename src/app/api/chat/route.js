import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import Anthropic from "@anthropic-ai/sdk";
import { getDocumentCatalogue, getDocumentContent } from "@/lib/paperless";
import {
  enrichAssets,
  getMapMarkers,
  listAlbums,
  listCities,
  listPeople,
  markersToAssets,
  searchByMapLocation,
  searchByMetadata,
  searchPhotos,
} from "@/lib/immich";
import { getDb } from "@/lib/db";
import { randomUUID } from "crypto";
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const INTELLIGENCE_LEVELS = {
  fast: "claude-haiku-4-5",
  smart: "claude-sonnet-5",
};
const DEFAULT_INTELLIGENCE = "fast";
// Vault-specific context lives in env so the repo stays generic.
const FAMILY_NAME = process.env.FAMILY_NAME || "the family";
const VAULT_CONTENTS =
  process.env.VAULT_CONTENTS ||
  "identity documents, licences, health cards, vehicle documents, and other household paperwork";
const ABBREVIATIONS =
  process.env.VAULT_ABBREVIATIONS || "DL = Driving Licence, DOB = Date of Birth";
function parsePeopleAliases() {
  try {
    const parsed = JSON.parse(process.env.PEOPLE_ALIASES || "{}");
    const out = {};
    for (const [name, list] of Object.entries(parsed)) {
      if (Array.isArray(list)) {
        out[name.trim().toLowerCase()] = list.map((a) => String(a).toLowerCase());
      }
    }
    return out;
  } catch {
    console.warn("PEOPLE_ALIASES is not valid JSON; ignoring");
    return {};
  }
}
const PEOPLE_ALIASES = parsePeopleAliases();
const SYSTEM_PROMPT = `You are a helpful family document vault assistant for ${FAMILY_NAME}.
You have access to their secure document vault containing ${VAULT_CONTENTS}.
You also have access to their photo library (Immich) with family pictures, memories, and events.

Common abbreviations: ${ABBREVIATIONS}

Rules:
- Answer based ONLY on documents and photos provided
- Never say "I don't have access" — everything is in the vault
- Never make up information
- Be concise and direct
- When multiple documents or photos are needed, provide all relevant info in one response
- Format numbers and dates clearly
- When you use a document, include its ID in your response as [doc:ID] so the UI can show a preview
- When you reference photos or videos, include [photo:ID] tags so the UI can show them — that is enough
- Do NOT list individual photos/videos as text bullets (no dates, people names, "(video)" labels, or captions per item)
- After a short answer (counts/summary), put the [photo:ID] tags on their own — the UI renders the gallery
- Never mention original file names (e.g. IMG_1234.HEIC)
- For photo count questions, treat the provided totals as authoritative — do not invent or underestimate counts
- Include several relevant [photo:ID] tags (photos and videos) so the gallery can display them
- Album matches ARE valid even when EXIF city/country is missing — never claim photos are missing just because location metadata is blank
- Prefer album counts when an album match is provided
- When map/geo search totals are provided, those count GPS-tagged photos near that place — report them distinctly from album counts
- Semantic/visual-similarity search results are labeled "(unconfirmed — visual similarity only)" in the context — these are a best-effort visual guess, NOT proof of location, album membership, or content. If a question asks about a specific place/trip and only unconfirmed semantic results exist (no album, no EXIF city, no geo-tagged matches), say so plainly (e.g. "I couldn't confirm any photos are actually from X — here are some visually similar photos instead") rather than presenting them as if they were confirmed`;
async function classifyIntent(question) {
  const response = await anthropic.messages.create({
    model: "claude-haiku-4-5",
    max_tokens: 10,
    messages: [
      {
        role: "user",
        content: `Classify this question as exactly one word: document, photo, or both.

- document = vault documents (passports, licences, cards, visas, paperwork)
- photo = pictures, memories, events, people in photos, trips, albums, places
- both = needs both documents and photos

Question: ${question}

Return ONLY one word: document, photo, or both`,
      },
    ],
  });
  const raw =
    response.content[0].type === "text"
      ? response.content[0].text.trim().toLowerCase()
      : "";
  if (raw.includes("both")) return "both";
  if (raw.includes("photo")) return "photo";
  return "document";
}
async function selectDocuments(question, history, catalogue, username) {
  const catalogueText = catalogue
    .map((d) => `- ID ${d.id}: ${d.title}`)
    .join("\n");
  const historyText = history
    .slice(-6)
    .map(
      (m) =>
        `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 150)}`,
    )
    .join("\n");
  const response = await anthropic.messages.create({
    model: "claude-haiku-4-5",
    max_tokens: 100,
    messages: [
      {
        role: "user",
        content: `Which documents are relevant to answer this question?

The person asking is: ${username}
When they say "my" or "I need", they mean documents belonging to ${username}.
Prioritise ${username}'s documents unless they ask about someone else.

Common abbreviations: ${ABBREVIATIONS}

Recent conversation:
${historyText || "None"}

Question: ${question}

Available documents:
${catalogueText}

Return ONLY comma-separated document IDs. If none relevant, return: none`,
      },
    ],
  });
  const raw =
    response.content[0].type === "text"
      ? response.content[0].text.trim().toLowerCase()
      : "";
  if (raw === "none" || !raw) return [];
  return raw
    .split(",")
    .map((s) => parseInt(s.trim()))
    .filter((n) => !isNaN(n));
}
function formatPhotoDate(asset) {
  const raw = asset.exifInfo?.dateTimeOriginal || asset.localDateTime;
  if (!raw) return "unknown date";
  const d = new Date(raw);
  if (isNaN(d.getTime())) return String(raw).slice(0, 10);
  return d.toISOString().slice(0, 10);
}
function formatPhotoLocation(asset) {
  const parts = [
    asset.exifInfo?.city,
    asset.exifInfo?.state,
    asset.exifInfo?.country,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "no EXIF location";
}
function formatPeople(asset) {
  const names = (asset.people || []).map((p) => p.name).filter(Boolean);
  return names.length ? names.join(", ") : "unidentified";
}
function matchPeopleInQuestion(question, people) {
  const q = question.toLowerCase();
  const matched = [];
  const seen = new Set();
  // Longer names first so "Jane Smith" wins over "Jane"
  const sorted = [...people].sort((a, b) => b.name.length - a.name.length);
  for (const person of sorted) {
    const name = person.name.trim();
    if (name.length < 2) continue;
    const re = new RegExp(
      `\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
      "i",
    );
    if (re.test(q) && !seen.has(person.id)) {
      seen.add(person.id);
      matched.push(person);
    }
  }
  // Nicknames come from PEOPLE_ALIASES env (JSON: name -> [aliases])
  const aliases = PEOPLE_ALIASES;
  for (const person of people) {
    const key = person.name.trim().toLowerCase();
    const aliasList = aliases[key];
    if (!aliasList) continue;
    if (
      aliasList.some((a) => new RegExp(`\\b${a}\\b`, "i").test(q)) &&
      !seen.has(person.id)
    ) {
      seen.add(person.id);
      matched.push(person);
    }
  }
  return matched;
}
function matchCitiesInQuestion(question, cities) {
  const q = question.toLowerCase();
  return cities
    .filter((city) => {
      if (city.length < 3) return false;
      const re = new RegExp(
        `\\b${city.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
      );
      return re.test(q);
    })
    .sort((a, b) => b.length - a.length);
}
const ALBUM_STOP_WORDS = new Set([
  "the",
  "and",
  "from",
  "photos",
  "photo",
  "pictures",
  "picture",
  "album",
  "trip",
  "vacation",
  "all",
  "with",
  "park",
  "farm",
  "area",
]);
function albumMatchScore(question, albumName) {
  const q = question.toLowerCase();
  const core = albumName
    .toLowerCase()
    .replace(/\b20\d{2}\b/g, "")
    .replace(/[()/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!core) return 0;
  const words = core
    .split(/\s+/)
    .filter((w) => w.length > 2 && !ALBUM_STOP_WORDS.has(w));
  // Only significant (non-stop) words count for the substring shortcut —
  // otherwise generic album names like "Photos from 2024" (core = "photos
  // from") spuriously substring-match almost any question ("...photos
  // from Punta Cana") since "photos" and "from" appear verbatim.
  if (words.length === 0) return 0;
  const significant = words.join(" ");
  if (q.includes(significant)) return significant.length + 100;
  const matched = words.filter((w) => q.includes(w));
  if (matched.length === 0) return 0;
  // Require all significant words for multi-word albums (e.g. punta + cana)
  if (words.length >= 2 && matched.length === words.length)
    return matched.join("").length + 50;
  if (words.length === 1 && words[0].length >= 4) return words[0].length;
  // Partial multi-word: at least 2 matched words
  if (matched.length >= 2) return matched.join("").length;
  return 0;
}
function matchAlbumsInQuestion(question, albums) {
  return albums
    .map((album) => ({
      album,
      score: albumMatchScore(question, album.albumName),
    }))
    .filter((x) => x.score > 0)
    .sort(
      (a, b) => b.score - a.score || b.album.assetCount - a.album.assetCount,
    )
    .map((x) => x.album);
}
function wantsBeachContent(question) {
  return /\bbeach(es)?\b|\bocean\b|\bsand\b|\bsea\b|\bshore\b/i.test(question);
}
function wantsVideos(question) {
  return /\bvideos?\b|\bclips?\b|\breels?\b/i.test(question);
}
function wantsPhotosOnly(question) {
  return (
    /\bphotos?\b|\bpictures?\b|\bimages?\b/i.test(question) &&
    !wantsVideos(question)
  );
}
/** Pull likely place-name candidates from the question for Immich places/map search. */
function extractLocationCandidates(question, cities, albums) {
  const candidates = [];
  const seen = new Set();
  const add = (raw) => {
    const name = raw
      .replace(/\b20\d{2}\b/g, "")
      .replace(/[?/!,.;:]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (name.length < 3) return;
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(name);
  };
  for (const city of matchCitiesInQuestion(question, cities)) add(city);
  for (const album of matchAlbumsInQuestion(question, albums)) {
    add(album.albumName);
  }
  // "in/from/at/near/around <Place>"
  const re =
    /\b(?:in|from|at|near|around|to)\s+([A-Za-z][A-Za-z'’-]*(?:\s+[A-Za-z][A-Za-z'’-]*){0,3})/gi;
  let match;
  while ((match = re.exec(question)) !== null) {
    const phrase = match[1]
      .replace(
        /\b(photos?|pictures?|videos?|albums?|and|or|with|the|my|our)\b/gi,
        "",
      )
      .trim();
    if (phrase) add(phrase);
  }
  return candidates;
}
async function buildPhotoContext(question) {
  const [people, cities, albums, mapMarkers] = await Promise.all([
    listPeople(),
    listCities(),
    listAlbums(),
    getMapMarkers(),
  ]);
  const matchedPeople = matchPeopleInQuestion(question, people);
  const matchedCities = matchCitiesInQuestion(question, cities);
  const matchedAlbums = matchAlbumsInQuestion(question, albums);
  const city = matchedCities[0];
  const album = matchedAlbums[0];
  const beach = wantsBeachContent(question);
  const locationCandidates = extractLocationCandidates(
    question,
    cities,
    albums,
  );
  const summaryLines = [];
  const semanticLines = [];
  const sampleAssets = [];
  const seenIds = new Set();
  const addSamples = (items) => {
    for (const item of items) {
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      sampleAssets.push(item);
      if (sampleAssets.length >= 16) break;
    }
  };
  // Map / GPS search — Immich places + map markers within radius
  const geoSeen = new Set();
  let anyGeoHit = false;
  for (const candidate of locationCandidates.slice(0, 4)) {
    const geo = await searchByMapLocation(candidate, {
      radiusKm: 50,
      markers: mapMarkers,
    });
    if (!geo) continue;
    const placeKey = `${geo.place.name}|${geo.place.latitude}|${geo.place.longitude}`;
    if (geoSeen.has(placeKey)) continue;
    geoSeen.add(placeKey);
    if (geo.total > 0) anyGeoHit = true;
    const region = [geo.place.admin1name, geo.place.admin2name]
      .filter(Boolean)
      .join(", ");
    summaryLines.push(
      `Map/GPS search near "${geo.place.name}"${region ? ` (${region})` : ""}: ` +
        `${geo.total} geo-tagged photos/videos within ${geo.radiusKm}km ` +
        `(lat ${geo.place.latitude.toFixed(4)}, lon ${geo.place.longitude.toFixed(4)})`,
    );
    addSamples(markersToAssets(geo.markers.slice(0, 20)));
  }
  if (album) {
    summaryLines.push(
      `Matched album "${album.albumName}": ${album.assetCount} photos/videos (authoritative album count)`,
    );
    const albumSamples = await searchByMetadata({
      albumIds: [album.id],
      size: 30,
    });
    addSamples(albumSamples.items);
    if (beach) {
      const beachHits = await searchPhotos("beach ocean sand shoreline", {
        albumIds: [album.id],
        size: 20,
      });
      semanticLines.push(
        `Beach/ocean visual-similarity matches inside album "${album.albumName}": ${beachHits.length} samples (unconfirmed — visual similarity only, not a full count)`,
      );
      addSamples(beachHits);
      if (wantsVideos(question) || !wantsPhotosOnly(question)) {
        const beachVideos = await searchPhotos("beach ocean waves", {
          albumIds: [album.id],
          type: "VIDEO",
          size: 10,
        });
        addSamples(beachVideos);
      }
      if (wantsPhotosOnly(question) || !wantsVideos(question)) {
        const beachImages = await searchPhotos("beach ocean sand", {
          albumIds: [album.id],
          type: "IMAGE",
          size: 10,
        });
        addSamples(beachImages);
      }
    }
  }
  if (city) {
    const cityResult = await searchByMetadata({ city, size: 50 });
    summaryLines.push(
      `Total photos with EXIF city "${city}": ${cityResult.total}`,
    );
    addSamples(cityResult.items);
    for (const person of matchedPeople) {
      const personCity = await searchByMetadata({
        city,
        personIds: [person.id],
        size: 20,
      });
      summaryLines.push(
        `Photos in ${city} with ${person.name}: ${personCity.total}`,
      );
      addSamples(personCity.items);
    }
    if (matchedPeople.length >= 2) {
      const together = await searchByMetadata({
        city,
        personIds: matchedPeople.map((p) => p.id),
        size: 20,
      });
      const names = matchedPeople.map((p) => p.name).join(" and ");
      summaryLines.push(
        `Photos in ${city} with ${names} together: ${together.total}`,
      );
      addSamples(together.items);
    }
  } else if (matchedPeople.length > 0 && !album) {
    for (const person of matchedPeople) {
      const personResult = await searchByMetadata({
        personIds: [person.id],
        size: 20,
      });
      summaryLines.push(
        `Total photos with ${person.name}: ${personResult.total}`,
      );
      addSamples(personResult.items);
    }
    if (matchedPeople.length >= 2) {
      const together = await searchByMetadata({
        personIds: matchedPeople.map((p) => p.id),
        size: 20,
      });
      const names = matchedPeople.map((p) => p.name).join(" and ");
      summaryLines.push(`Photos with ${names} together: ${together.total}`);
      addSamples(together.items);
    }
  }
  // Semantic search — always run so places without EXIF still surface results
  const smartQuery =
    [
      album?.albumName.replace(/\b20\d{2}\b/g, "").trim(),
      city,
      locationCandidates[0],
      beach ? "beach" : null,
      matchedPeople.map((p) => p.name).join(" "),
      !album && !city && locationCandidates.length === 0 ? question : null,
    ]
      .filter(Boolean)
      .join(" ")
      .trim() || question;
  const smart = await searchPhotos(smartQuery, {
    size: 30,
    albumIds: album ? [album.id] : undefined,
  });
  if (smart.length && !album) {
    semanticLines.push(
      `Visual-similarity search for "${smartQuery}" returned ${smart.length} samples (unconfirmed — CLIP visual similarity only; does NOT confirm location, album, or exact content)`,
    );
  }
  addSamples(smart);
  // If the question implied a specific place but nothing confirmed it (no geo
  // hit, no album, no EXIF city match), say so explicitly instead of quietly
  // handing the model unscoped semantic results as if they answered the
  // location question.
  if (locationCandidates.length > 0 && !anyGeoHit && !album && !city) {
    summaryLines.push(
      `No confirmed matches (geo-tagged, album, or EXIF city) found for: ${locationCandidates.slice(0, 4).join(", ")}. Any results below are visual-similarity guesses only, not confirmed to be from that place.`,
    );
  }
  if (
    summaryLines.length === 0 &&
    semanticLines.length === 0 &&
    smart.length === 0
  ) {
    return { context: "No relevant photos found.", photoIds: [] };
  }
  const enriched = await enrichAssets(sampleAssets, 12);
  const samples = enriched.map(
    (p) =>
      `${p.type === "VIDEO" ? "Video" : "Photo"} [photo:${p.id}] taken ${formatPhotoDate(p)} · location: ${formatPhotoLocation(p)} · people: ${formatPeople(p)}`,
  );
  const parts = [];
  if (summaryLines.length) {
    parts.push(
      `Photo search results (confirmed):\n${summaryLines.join("\n")}`,
    );
  }
  if (semanticLines.length) {
    parts.push(
      `Visual-similarity search results (unconfirmed):\n${semanticLines.join("\n")}`,
    );
  }
  if (album) {
    parts.push(
      `Note: Album matches may include assets without GPS. Map/GPS totals only count geo-tagged media. Prefer album count for "how many in this trip/album" questions.`,
    );
  }
  if (samples.length) {
    parts.push(
      `Sample media IDs for the UI gallery — include these [photo:ID] tags in your reply, ` +
        `but do NOT describe or list them as text (no dates, names, or "(video)" lines):\n${samples.join("\n")}`,
    );
  }
  return {
    context: parts.join("\n\n"),
    photoIds: enriched.map((p) => p.id),
  };
}
export async function POST(req) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { message, conversationId, history = [], intelligence } =
    await req.json();
  const model = INTELLIGENCE_LEVELS[intelligence]
    ? intelligence
    : DEFAULT_INTELLIGENCE;
  const username = session.user.name?.split(" ")[0]?.toLowerCase() || "user";
  const email = session.user.email;
  // Get or create conversation
  const db = getDb();
  let convId = conversationId;
  if (!convId) {
    convId = randomUUID();
    db.prepare(
      `
      INSERT INTO conversations (id, user_email, title)
      VALUES (?, ?, ?)
    `,
    ).run(convId, email, message.slice(0, 60));
  }
  // Save user message
  const userMsgId = randomUUID();
  db.prepare(
    `
    INSERT INTO messages (id, conversation_id, role, content)
    VALUES (?, ?, 'user', ?)
  `,
  ).run(userMsgId, convId, message);
  // Update conversation updated_at
  db.prepare(
    `UPDATE conversations SET updated_at = unixepoch() WHERE id = ?`,
  ).run(convId);
  const intent = await classifyIntent(message);
  let docIds = [];
  let photoIds = [];
  let docsContext = "No relevant documents found in the vault.";
  let photosContext = "";
  if (intent === "document" || intent === "both") {
    const catalogue = await getDocumentCatalogue();
    docIds = await selectDocuments(message, history, catalogue, username);
    const docContents = [];
    for (const id of docIds.slice(0, 5)) {
      const content = await getDocumentContent(id);
      const title =
        catalogue.find((d) => d.id === id)?.title || `Document ${id}`;
      if (content) {
        docContents.push({ id, title, content: content.slice(0, 2000) });
      }
    }
    docsContext =
      docContents.length > 0
        ? docContents
            .map((d) => `Document [doc:${d.id}] "${d.title}":\n${d.content}`)
            .join("\n\n---\n\n")
        : "No relevant documents found in the vault.";
  }
  if (intent === "photo" || intent === "both") {
    const photoResult = await buildPhotoContext(message);
    photosContext = photoResult.context;
    photoIds = photoResult.photoIds;
  }
  const vaultBlocks = [];
  if (intent !== "photo") {
    vaultBlocks.push(`Vault documents:\n${docsContext}`);
  }
  if (photosContext) {
    vaultBlocks.push(`Vault photos:\n${photosContext}`);
  }
  // Build messages for Claude
  const messages = [];
  for (const h of history.slice(-8)) {
    messages.push({ role: h.role, content: h.content });
  }
  messages.push({
    role: "user",
    content: `${vaultBlocks.join("\n\n")}\n\nQuestion: ${message}`,
  });
  // Stream response
  const encoder = new TextEncoder();
  let fullResponse = "";
  const stream = new ReadableStream({
    async start(controller) {
      // Send conversation ID, doc IDs, and photo IDs first
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({ type: "meta", conversationId: convId, docIds, photoIds, intelligence: model })}\n\n`,
        ),
      );
      const anthropicStream = await anthropic.messages.stream({
        model: INTELLIGENCE_LEVELS[model],
        max_tokens: 800,
        system: SYSTEM_PROMPT,
        messages,
      });
      for await (const chunk of anthropicStream) {
        if (
          chunk.type === "content_block_delta" &&
          chunk.delta.type === "text_delta"
        ) {
          const text = chunk.delta.text;
          fullResponse += text;
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ type: "text", text })}\n\n`,
            ),
          );
        }
      }
      // Save assistant message (sources remain doc IDs only)
      const assistantMsgId = randomUUID();
      db.prepare(
        `
        INSERT INTO messages (id, conversation_id, role, content, sources)
        VALUES (?, ?, 'assistant', ?, ?)
      `,
      ).run(assistantMsgId, convId, fullResponse, JSON.stringify(docIds));
      // Update conversation title from first message if new
      if (!conversationId) {
        db.prepare(`UPDATE conversations SET title = ? WHERE id = ?`).run(
          message.slice(0, 60),
          convId,
        );
      }
      controller.enqueue(
        encoder.encode(`data: ${JSON.stringify({ type: "done" })}\n\n`),
      );
      controller.close();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
