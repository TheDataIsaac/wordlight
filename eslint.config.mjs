// Rules that catch mistakes, and none about style (npm run lint). Nothing here ships with the app.
import globals from 'globals';

const rules={
 'no-undef':'error','no-unused-vars':['error',{args:'none',caughtErrors:'none',varsIgnorePattern:'^_',destructuredArrayIgnorePattern:'^_',ignoreRestSiblings:true}],
 'no-unreachable':'error','no-dupe-keys':'error','no-dupe-else-if':'error','no-self-compare':'error','no-self-assign':'error',
 'no-unsafe-finally':'error','no-cond-assign':['error','except-parens'],'use-isnan':'error','valid-typeof':'error','no-constant-binary-expression':'error',
 'no-import-assign':'error','no-const-assign':'error'
};
export default [
 {ignores:['node_modules/','build/','deploy/','qa/','.wordlight-data/']},
 {files:['**/*.{js,mjs}'],languageOptions:{sourceType:'module',globals:globals.node},rules},
 {files:['dist/**'],languageOptions:{globals:globals.browser}},
 // The sound worklet runs in its own thread, with its own globals.
 {files:['dist/listen-worklet.js'],languageOptions:{globals:globals.audioWorklet}},
 // The browser tests hold functions that run inside the page. A name a test no longer uses does no harm.
 {files:['**/*.test.mjs','tests.mjs'],languageOptions:{globals:globals.browser},rules:{'no-unused-vars':'off'}}
];
