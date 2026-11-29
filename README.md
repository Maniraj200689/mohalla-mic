# Mohalla Mic

Mohalla Mic is a neighbourhood reporting demo for garbage, water and streetlight issues. Residents can speak or type a report, choose a map location, and review the wording and sanitized location before confirming.

- Voice reporting in Indian English, Hindi and Kannada with live transcription, typed fallback and matching-language read-back.
- Optional Chrome on-device recognition for English and Hindi. Language pack setup requires approval.
- A local complaint dashboard and map, duplicate report merging, simulated neighbour verification and a weekly brief with a spoken summary.

Built with Next.js, React, TypeScript, Tailwind CSS and Leaflet. The map uses OpenStreetMap tiles and Photon geocoding. Reports and preferences are stored in the current browser. The app requires no API keys.

## Run with Docker

With Docker and the Compose plugin running, execute:

```sh
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). Compose binds the standalone Next.js server to the local machine. Run `docker compose down` to stop it.

For local development with Node.js 24, use `npm ci` and `npm run dev`. To validate a change, run `npm run lint`, `npx tsc --noEmit --incremental false`, `npx vitest run --configLoader runner` and `npm run build`.

## Known limitations

- Speech recognition, interim results and voice quality depend on the browser, installed voices, permissions and sometimes the network. Browser-based recognition may send speech to its provider. Mohalla Mic stores no audio. If a matching read-back voice is missing, the written summary stays available.
- Search and map tiles depend on external services. A selected map location is saved with the report, so review the location and wording before confirming. Redaction covers common patterns and can miss personal details.
- Reports are local to the browser and can be lost if its data is cleared. Neighbour verification is simulated and does not submit reports to public authorities.
