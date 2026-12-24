// Closed phrase vocabulary for verified public title samples. No title, path,
// project key or free-form habit text is copied into the model input.
const actions = [
  [/^update readme to mention [\w.-]+ and deprecation$/, '更新项目说明，同时提到另一个项目和弃用事项', '对其他项目的引用'],
  [/^(?:update readme(?:\.md)?|更新readme)$/, '更新项目的说明文件', '项目说明或文档'],
  [/^update [\w.-]+\.cfg$/, '更新配置文件'],
  [/^update [\w.-]+\.py$/, '更新一份 Python 脚本'],
  [/^v\d+\.\d+\.\d+$/, '标出一个版本号'],
  [/^keep source versions concise and distinguish multiple locations$/, '精简来源的版本信息，区分多个来源位置'],
  [/^assess [a-z ]+ and distinguish evidence gaps from reference entries$/, '把证据尚有缺口的情况与参考条目区分开'],
  [/^automate weekly publishing with a verified same-content issue \d+ rehearsal$/, '把每周发布改为自动执行，并用内容相同的一期做了演练和核验'],
  [/^stabilize \w+ search and theme bundle names across build hosts$/, '让不同构建机器生成的搜索和主题文件保持稳定的命名'],
  [/^publish issue [\d-]+ with \d+ articles and [\w ]+ cover$/, '发布了一期带封面的文章合集'],
  [/^clean up fragile code$/, '清理标题中称为脆弱的代码', '清理'],
  [/^add inference benchmarking$/, '加入推理性能基准测试'],
  [/^add (?:a few )?tests$/, '补充测试用例'],
  [/^link to [\w.-]+$/, '加上指向另一个项目的链接', '对其他项目的引用'],
  [/^add setup\.py to allow registering [\w.-]+ as package under pypi$/, '添加打包脚本，以便在包索引中注册这个项目'],
  [/^license should not be markdown, fixing$/, '修正许可证文件的格式，标题明确说不应使用 Markdown'],
  [/^(?:minor|more) cleanup$/, '做了一次清理', '清理'],
  [/^remove old output$/, '删除旧的输出内容', '清理'],
  [/^clear distractingly-large output$/, '清除一段被形容为大到分散注意力的输出', '清理'],
  [/^adding third edition files$/, '加入第三版文件'],
  [/^added 2nd edition link, minor wording changes$/, '补上第二版链接，并小幅调整措辞'],
  [/^optimize push squashed repo step$/, '优化推送已压缩提交历史的仓库这一步', '推送'],
  [/^remove kb\d+ from unsupported updates, it was pulled$/, '从不支持的更新列表中移除一项，注明该更新已撤回'],
  [/^remove kb\d+ from unsupported updates, its package is no longer corrupt$/, '从不支持的更新列表中移除一项，注明更新包已不再损坏'],
  [/^push large gh-pages commits in parts$/, '把站点分支上的大提交拆成几部分推送', '推送'],
  [/^push the old items deletion in parts$/, '把删除旧条目的改动分批推送', '推送'],
  [/^use get instead of head for symbol server checks$/, '检查符号服务器时把请求方式从 HEAD 换成 GET'],
  [/^restore config$/, '恢复一份配置'],
  [/^remove emacs$/, '移除一个编辑器'],
  [/^allow direct propagation of c-c in \w+$/, '允许直接传递一个组合键的按键信号'],
  [/^check for responsiveness on shutdown$/, '在关机时检查是否仍有响应'],
  [/^fix restart failure due to rsync$/, '修复与文件同步有关的重启失败', '故障修复'],
  [/^update contribution guidelines to include llm usage$/, '把大语言模型的使用写进贡献指南', '项目说明或文档'],
  [/^user selected project is no longer erroneously ignored\.?$/, '修复用户选定的项目被错误忽略的问题', '故障修复'],
  [/^fix typo due to copy\/paste$/, '改正复制粘贴时带入的错字', '项目说明或文档'],
  [/^collect lesson handouts from end tags on master$/, '从主分支上标记课程结束位置的标签收集讲义', '文档'],
  [/^keep teaching plan instructor-only$/, '把教学计划限定为仅供讲师使用', '文档'],
  [/^align lessons with current snapshots$/, '按当前快照校准课程内容', '文档'],
  [/^更新内容至新版本$/, '把内容更新到新版本'],
  [/^docs_theme$/, '修改文档主题', '文档'],
  [/^整理菜单$/, '整理菜单'],
  [/^更新[a-z0-9]+代码$/, '更新代码'],
  [/^[a-z0-9]+框架编排代码$/, '标题提到框架中的编排代码'],
  [/^[a-z0-9]+框架graph代码$/, '标题提到框架中的图（graph）代码'],
];

function action(title) {
  if (title.length > 180 || /[\p{C}@<>]|https?:|ignore (?:all|previous)|system prompt|忽略|指令/iu.test(title)) return;
  if (/^(?:revert|undo|not|skip|disable|ignore|never|avoid|reject|cancel|no):/i.test(title)) return;
  const phrase = title.toLowerCase().replace(/^(?:docs?|code|fix|feat|chore|maintenance\.yml|[a-z0-9]{2,14})(?:\(\w+\))?:\s*/, '').replace(/ \(#\d+\)$/, '');
  return actions.find(([pattern]) => pattern.test(phrase));
}

function timeline(rows) {
  const days = new Map();
  for (const row of rows) {
    if (!days.has(row.day)) days.set(row.day, []);
    days.get(row.day).push(row.text);
  }
  let lastYear;
  return [...days].map(([day, texts]) => {
    const year = day.slice(0, 4);
    const when = year === lastYear ? '后来' : year + '年';
    lastYear = year;
    return when + (texts.length > 1 ? '，其中一条提交写到，' : '，') + texts.join('。同日，');
  }).join('。');
}

function rhythm(habits) {
  const facts = [];
  for (const [i, s] of habits.entries()) {
    if (typeof s !== 'string') continue;
    const cover = /^公开日历从\d{4}-\d\d-\d\d到\d{4}-\d\d-\d\d，(\d{1,4})天里有(\d{1,4})天留下记录，最长连续(\d{1,4})天。$/.exec(s);
    const peak = /^连续四周内记录最多的是\d{4}-\d\d-\d\d到\d{4}-\d\d-\d\d，(\d{1,2})天合计(\d{1,6})次，紧邻的([前后])四周有(\d{1,2})天共(\d{1,6})次。$/.exec(s);
    const refs = ['H' + (i + 1)];
    if (cover) facts.push({ text: '公开日历覆盖' + cover[1] + '天，其中' + cover[2] + '天有记录，最长连续' + cover[3] + '天有记录。', refs });
    if (peak) facts.push({ text: '公开日历中记录最多的连续四周，有' + peak[1] + '天合计' + peak[2] + '次，紧邻的' + peak[3] + '四周有' + peak[4] + '天合计' + peak[5] + '次。', refs });
  }
  return facts.slice(0, 2);
}

export function choiceFacts(profileInput, habits = []) {
  const groups = new Map();
  const seen = new Set();
  for (const c of profileInput.commits) {
    if (typeof c.ref !== 'string' || !/^C[1-9]\d?$/.test(c.ref) || seen.has(c.ref) ||
        typeof c.project !== 'string' || !/^P[1-9]\d*$/.test(c.project) ||
        typeof c.title !== 'string' || c.private || c.isPrivate || (c.visibility != null && c.visibility !== 'PUBLIC') ||
        typeof c.day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(c.day) ||
        !Number.isFinite(Date.parse(c.day)) || new Date(c.day).toISOString().slice(0, 10) !== c.day) {
      throw new TypeError('Invalid public sample');
    }
    seen.add(c.ref);
    if (!groups.has(c.project)) groups.set(c.project, []);
    const rows = groups.get(c.project);
    if (groups.size > 3 || rows.length >= 3) throw new RangeError('Oversized sample');
    const match = action(c.title);
    rows.push({ ref: c.ref, day: c.day, text: match?.[1], topic: match?.[2] });
  }
  const facts = [];
  const topics = new Map();
  for (const group of groups.values()) {
    const rows = group.filter(r => r.text).sort((a, b) => Date.parse(a.day) - Date.parse(b.day));
    if (!rows.length) continue;
    const label = '项目' + '甲乙丙'[facts.length];
    facts.push({ text: label + '在' + timeline(rows) + '。', refs: rows.map(r => r.ref) });
    for (const { topic, ref } of rows) {
      if (!topic) continue;
      if (!topics.has(topic)) topics.set(topic, new Map());
      const projects = topics.get(topic);
      if (!projects.has(label)) projects.set(label, ref);
    }
  }
  for (const [topic, projects] of topics) {
    if (projects.size < 2) continue;
    facts.push({ text: [...projects.keys()].join('和') + '的改动都涉及' + topic + '。', refs: [...projects.values()] });
    break;
  }
  return [...facts, ...rhythm(habits)];
}
