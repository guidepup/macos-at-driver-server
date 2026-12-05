"use strict";

const { exec: _exec, execFile: _execFile } = require("child_process");
const fs = require("fs/promises");
const { resolve } = require("path");
const { promisify } = require("util");

const debug = require("debug")("install");

const LSREGISTER_EXECUTABLE_PATH =
  "/System/Library/Frameworks/CoreServices.framework/Versions/Current/Frameworks/LaunchServices.framework/Versions/Current/Support/lsregister";

const APPLICATION_NAME = "MacOSATDriverServer.app";

const EXTENSION_IDENTIFIER =
  "com.bocoup.MacOSATDriverServer.MacOSATDriverServerExtension";

const VOICE_IDENTIFIER = `${EXTENSION_IDENTIFIER}.MacOSATDriverServerExtension`;

const VOICE_NAME = "MacOSATDriverServerExtensionVoice";

const VOICEOVER_PREFERENCES_DOMAIN = "com.apple.SpeakSelection";

const VOICEOVER_VOICE_SELECTIONS_KEY = "VoiceOverDefaultVoiceSelections";

const execFile = promisify(_execFile);

const exec = async (command, options) => {
  try {
    return await promisify(_exec)(command, options);
  } catch (error) {
    const cwd = options?.cwd || process.cwd();
    const cwdExists = !!(await fs.stat(cwd).catch(() => null));

    if (error.code === "ENOENT" && !cwdExists) {
      throw new Error(`Cannot access directory: ${cwd}`, { cause: error });
    }
    throw error;
  }
};

exports.install = async function () {
  const options = await getExecOptions();

  await removeQuarantine(options);
  await registerExtensions(options);
  await enableExtension();
  await waitForVoice();
  await setVoiceOverVoice(VOICE_IDENTIFIER);

  console.log("Installation completed.");
};

exports.uninstall = async function () {
  const options = await getExecOptions();
  await clearVoiceOverVoice(VOICE_IDENTIFIER);
  await disableExtension();
  await unregisterExtensions(options);

  console.log("Uninstallation completed.");
};

const isInstalled = async function () {
  let stdout;

  try {
    ({ stdout } = await exec("pluginkit -m -v -p com.apple.AudioUnit"));
  } catch (error) {
    throw error;
  }

  return stdout.includes(EXTENSION_IDENTIFIER);
};

const getExecOptions = async function () {
  const buildDirectories = ["Debug", "Release"];

  for (const configuration of buildDirectories) {
    const cwd = resolve(
      __dirname,
      `../src/MacOSATDriverServer/Build/${configuration}`,
    );
    const appPath = resolve(cwd, APPLICATION_NAME);
    if (await fs.stat(appPath).catch(() => null)) {
      return { cwd };
    }
  }

  throw new Error(
    `Cannot find ${APPLICATION_NAME} in the Debug or Release Xcode build output`,
  );
};

async function removeQuarantine(options) {
  debug("Removing macOS quarantine");
  await exec(
    `xattr -r -d com.apple.quarantine "./${APPLICATION_NAME}" 2>/dev/null || true`,
    options,
  );
}

async function registerExtensions(options) {
  debug("Registering trusted macOS extension");
  try {
    await exec(
      `${LSREGISTER_EXECUTABLE_PATH} -f -R -trusted "./${APPLICATION_NAME}"`,
      options,
    );
  } catch (error) {
    debug(
      "Modern Launch Services registration flags were rejected; retrying with the compatible form",
    );
    await exec(
      `${LSREGISTER_EXECUTABLE_PATH} -f "./${APPLICATION_NAME}"`,
      options,
    );
  }
}

async function unregisterExtensions(options) {
  debug("Unregistering trusted macOS extension");

  await exec(
    `${LSREGISTER_EXECUTABLE_PATH} -u "./${APPLICATION_NAME}"`,
    options,
  );
}

async function disableExtension() {
  debug("Disabling macOS extension");

  await exec(`pluginkit -e ignore -i ${EXTENSION_IDENTIFIER}`).catch(() => {});
}

async function enableExtension() {
  debug("Enabling macOS extension");

  await exec(`pluginkit -e use -i ${EXTENSION_IDENTIFIER}`);

  for (let attempt = 0; attempt < 50; attempt++) {
    if (await isInstalled()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error(
    `The MacOSATDriverServer speech extension did not register as "${EXTENSION_IDENTIFIER}"`,
  );
}

async function waitForVoice() {
  debug(`Waiting for speech voice "${VOICE_NAME}"`);

  for (let attempt = 0; attempt < 60; attempt++) {
    const { stdout } = await execFile("say", ["-v", "?"]).catch(() => ({
      stdout: "",
    }));

    if (stdout.includes(VOICE_NAME)) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(
    `The MacOSATDriverServer speech voice "${VOICE_NAME}" did not appear in say -v '?'`,
  );
}

function buildVoiceSelectionsPlist(voiceId) {
  const entry =
    "<dict>" +
    "<key>_type</key><string>Speech.VoiceSelection</string>" +
    "<key>_version</key><integer>0</integer>" +
    "<key>boundLanguage</key><string>en</string>" +
    `<key>voiceId</key><string>${voiceId}</string>` +
    "</dict>";

  return `<array><string>en</string>${entry}<string>en-US</string>${entry}</array>`;
}

async function setVoiceOverVoice(voiceId) {
  debug(`Setting VoiceOver voice to "${voiceId}"`);

  await execFile("defaults", [
    "write",
    VOICEOVER_PREFERENCES_DOMAIN,
    VOICEOVER_VOICE_SELECTIONS_KEY,
    buildVoiceSelectionsPlist(voiceId),
  ]);
}

async function clearVoiceOverVoice(voiceId) {
  debug("Clearing VoiceOver voice preference if set to extension voice");

  const { stdout } = await execFile("defaults", [
    "read",
    VOICEOVER_PREFERENCES_DOMAIN,
    VOICEOVER_VOICE_SELECTIONS_KEY,
  ]).catch(() => ({ stdout: "" }));

  if (!stdout.includes(voiceId)) {
    return;
  }

  await execFile("defaults", [
    "delete",
    VOICEOVER_PREFERENCES_DOMAIN,
    VOICEOVER_VOICE_SELECTIONS_KEY,
  ]).catch(() => {});
}
