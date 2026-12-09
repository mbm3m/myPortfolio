# myPortfolio

Personal site of Mohammad Almotawa, backend engineer.

The hero is a real-time Three.js scene of an event-driven system: services are nodes, RabbitMQ is the broker in the middle, and every message is a spark of light. The "live" event log is driven by the scene: a line is printed each time a message reaches a service. Click anywhere in the hero to send a burst of payments through the system.

- No build step and no framework. Static `index.html`, `styles.css`, `script.js` (UI), `scene.js` (WebGL).
- Three.js loads from jsDelivr through an import map.
- Falls back to a plain gradient (and a simulated log) when WebGL is not available.
- Respects `prefers-reduced-motion`.

Run locally:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```
