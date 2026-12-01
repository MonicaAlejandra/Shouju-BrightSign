"use strict";

var assert = require("assert");
var fs = require("fs");
var path = require("path");
var vm = require("vm");

function createElementStub() {
  var element = {
    attributes: {},
    children: [],
    className: "",
    disabled: false,
    isConnected: true,
    listeners: {},
    offsetWidth: 1280,
    style: { setProperty: function (name, value) { element.style[name] = value; } },
    addEventListener: function (name, callback) { element.listeners[name] = callback; },
    appendChild: function (child) { element.children.push(child); },
    cloneNode: function () { return createElementStub(); },
    querySelectorAll: function (selector) {
      return element.children.filter(function (child) {
        return child.classList.contains(selector.slice(1));
      });
    },
    removeAttribute: function () {},
    setAttribute: function (name, value) { element.attributes[name] = value; }
  };
  element.classList = {
    add: function (name) {
      if (!element.classList.contains(name)) element.className += " " + name;
    },
    contains: function (name) { return element.className.split(/\s+/).indexOf(name) !== -1; },
    remove: function (name) {
      element.className = element.className.split(/\s+/).filter(function (value) {
        return value !== name;
      }).join(" ");
    }
  };
  Object.defineProperty(element, "innerHTML", {
    set: function () { element.children = []; }
  });
  return element;
}

var projectRoot = path.join(__dirname, "..");
var config = JSON.parse(fs.readFileSync(path.join(projectRoot, "intro-videos.json"), "utf8"));
var bundledText = JSON.stringify(config);
var custom = JSON.parse(bundledText);
custom.videos.forEach(function (video) {
  video.ja = "外部設定テスト " + video.id;
  video.en = "External Config Test " + video.id;
  video.color = "#123ABC";
  video.enabled = video.id !== 8;
});
custom.videos.reverse();
var externalConfigText = "\uFEFF" + JSON.stringify(custom, null, 2).replace(/\n/g, "\r\n") + "\r\n";
var appPath = path.join(projectRoot, "app.js");
var appSource = fs.readFileSync(appPath, "utf8");
function run(external, bundled) {
  var requestedPath = "";
  var elements = { stage: createElementStub(), "panel-image": createElementStub(), hotspots: createElementStub() };
  var context = {
    Buffer: Buffer,
    console: { error: function () {}, log: function () {}, warn: function () {} },
    document: {
      createElement: createElementStub,
      getElementById: function (id) { return elements[id]; }
    },
    Image: function () {},
    XMLHttpRequest: function () {
      this.open = function () {};
      this.send = function () {
        this.readyState = 4;
        this.status = bundled === null ? 404 : 200;
        this.responseText = bundled;
        this.onreadystatechange();
      };
    },
    require: function (name) {
      if (name !== "fs") throw new Error("Unexpected device module: " + name);
      return { readFile: function (filePath, encoding, callback) {
        requestedPath = filePath;
        callback(external === null ? {code: "ENOENT"} : null, external);
      } };
    },
    window: {
      BRIGHTSIGN_BLURAY_CONFIG: {}, BRIGHTSIGN_PROJECTOR_CONFIG: {},
      BRIGHTSIGN_SWITCHER_CONFIG: {}, BRIGHTSIGN_UDP_CONFIG: {},
      addEventListener: function () {}, clearInterval: function () {}, clearTimeout: function () {},
      getComputedStyle: function () { return { backgroundColor: "#000" }; },
      innerHeight: 800, innerWidth: 1280,
      setInterval: function () { return 0; }, setTimeout: function () { return 0; }
    }
  };
  vm.runInNewContext(appSource, context, { filename: "app.js" });
  assert.strictEqual(requestedPath, "/storage/sd/intro-videos.json");
  var tab = elements.hotspots.children.filter(function (button) { return button.attributes["aria-label"] === "紹介映像"; })[0];
  tab.listeners.click();
  return elements.hotspots.querySelectorAll(".intro-button");
}
function verify(buttons, expected, colors) {
  assert.strictEqual(buttons.length, 24);
  expected.videos.forEach(function (v) {
    var b = buttons[v.id - 1];
    assert.strictEqual(b.attributes["aria-label"], v.ja);
    assert.strictEqual(b.children[1].textContent, v.en);
    assert.strictEqual(b.disabled, !v.enabled);
    if (colors) assert.strictEqual(b.style["--intro-button-color"], v.color);
  });
}
verify(run(externalConfigText, bundledText), custom, true);
verify(run(null, bundledText), config, true);
var legacy = {videos: config.videos.map(function(v) {return {id:v.id, ja:"OLD",en:"OLD"};})};
verify(run(JSON.stringify(legacy), bundledText), config, true);
["commandId", "color", "enabled", "id", "ja"].forEach(function(key) {
  var invalid = JSON.parse(externalConfigText.replace(/^\uFEFF/, ""));
  invalid.videos[0][key] = null;
  verify(run(JSON.stringify(invalid), bundledText), config, true);
});
verify(run(null, null), config, false);
console.log("Config self-test passed: all 24 names/colors/status; reordered IDs; BOM/CRLF; external priority; legacy/invalid fallback; built-in defaults.");
