# Satellite base map

The user-supplied SRM University screenshot is bundled unchanged at `app/assets/srm-campus-satellite.png`. Its existing map labels remain visible. The app loads it by default, including after refresh. No external imagery API is used.

`app/campus.js` records its 1580 × 647 dimensions and eight normalized sample anchors. The Engineering block, Hostel A2/A3, SRM Hospital and Sports complex names follow labels visible in the screenshot. Other names describe visible buildings or lawn areas provisionally. Exact building identity, access point positions and image georeferencing remain unverified. All positions can be edited.

Canvas dimensions follow the natural image dimensions. Heatmap distance calculations account for the image aspect ratio, so a given pixel offset has equal influence horizontally and vertically. Exported PNGs use these same dimensions, including both maps in Compare mode. Existing Google labels are part of the source image and are preserved.

The SRM map uses its own browser storage key (`signal-lab-srm-campus-v1`) so old schematic coordinates do not cover the satellite image. The old workspace key is left untouched. Uploaded replacement images remain session-only; “Restore campus image” returns to the bundled screenshot. Placement changes persist in the new workspace.

## Future live imagery adapter

TODO-GEO-01: Obtain verified geographic reference coordinates for at least two suitable map corners and verify projection/orientation. A screenshot alone provides no trustworthy GPS bounds.

TODO-GEO-02: Implement a provider adapter for a supported live mapping service, following the provider's current setup, attribution, credential and usage requirements. Keep provider configuration separate from this offline image renderer. The supplied screenshot remains the fallback.

TODO-GEO-03: Convert measured GPS samples to map coordinates, reject inaccurate fixes, retain accuracy metadata, and keep measured records separate from hypothetical demo data.

TODO-GEO-04: Preserve provider attribution and provenance in map exports. Do not describe interpolated demo values as field observations.
