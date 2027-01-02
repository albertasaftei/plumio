const { build } = require("./package.json");

module.exports = {
  ...build,
  extraResources: build.extraResources.map((resource) =>
    resource.to === "frontend"
      ? { ...resource, from: "../frontend-solid2/dist/desktop" }
      : resource,
  ),
};
