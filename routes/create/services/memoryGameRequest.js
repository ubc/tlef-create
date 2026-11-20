const changes = /(?:replace|change|remove|add|generate|create)\s+(?:(?:the|a|an|new|another|additional|more|existing|\d+)\s+){0,3}(?:images?|pictures?|audio|media|pairing|matching\s+pairs?|card\s+back|settings)\b|(?:replace|change|alter|remove|delete|add|generate|create)\s+(?:(?:the|a|an|new|another|additional|more|existing|\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+){0,3}(?:cards?|pairs?)\b(?!\s+(?:descriptions?|explanations?|text|captions?))|(?:change|alter)\s+(?:the\s+)?(?:card\s+count|number\s+of\s+cards)\b|(?:turn\s+(?:on|off)|switch\s+(?:on|off)|enable|disable|toggle|change|alter)\s+(?:the\s+)?(?:retry(?:\s+(?:setting|button))?|grid|sound|image\s+alt\s+text|translations?|licenses?)\b|(?:替换|更换|新增|增加|添加|删除|生成|修改)(?:[一二三四五六七八九十百\d]+[张个组对]?新?)?(?:图片|图像|音频|媒体|卡片数量|配对关系|卡背|设置|卡片)(?!说明|解释|描述|文字)|(?:关闭|开启|启用|停用|禁用|切换)(?:重试|网格|声音|音频|设置)/giu;
export function memoryRequestChangesProtectedFields(instructions) {
  const text = String(instructions || '');
  return [...text.matchAll(changes)].some(match => {
    const clause = text.slice(Math.max(0, match.index - 90), match.index).split(/[.!?。！？;\n]|\b(?:but|however|yet|instead)\b|但是|不过|然而/iu).at(-1) || '';
    return !/(?:\b(?:do not|don't|never|without|avoid|must not|rather than)\b(?:\s+\w+){0,3}\s*|(?:不要|不需要|避免|无需|禁止)\s*)$/iu.test(clause);
  });
}
