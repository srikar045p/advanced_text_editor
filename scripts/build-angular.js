const { execSync } = require('child_process');
const path = require('path');

try {
  const rootDir = path.resolve(__dirname, '..');

  // Use 'npx' or simply the command name 'ngc'.
  // When running via 'npm run build:angular', npm adds node_modules/.bin to the PATH.
  // So simply calling 'ngc' works on both Linux and Windows (where it finds ngc.cmd).
  const command = 'ngc -p tsconfig.angular.json';

  console.log(`Running Angular Compiler: ${command}`);

  execSync(command, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: true
  });

  console.log('Angular build completed successfully.');

} catch (error) {
  console.error('Angular build failed.');
  process.exit(1);
}
