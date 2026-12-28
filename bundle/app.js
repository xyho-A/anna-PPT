import {connect} from './src/platform/anna.js';
import {workspace} from './src/ui/workspace.js';

connect().then(workspace).catch(error => {
  const notice = document.querySelector('#notice');
  notice.hidden = false;
  notice.textContent = '启动失败，请检查 Anna 连接或使用本地预览服务。' + error.message;
  document.querySelector('main').dataset.view = 'assistant';
});
