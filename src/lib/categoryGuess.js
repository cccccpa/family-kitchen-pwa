const SEASONING = ['盐', '糖', '油', '酱油', '生抽', '老抽', '醋', '料酒', '蚝油', '胡椒', '花椒', '八角', '桂皮', '香叶', '淀粉', '味精', '鸡精', '孜然', '豆瓣酱', '番茄酱', '香油']
const DRY = ['米', '面', '豆', '木耳', '香菇', '坚果', '花生', '冰糖', '粉丝', '紫菜', '海带', '燕麦']
const FRESH = ['肉', '鱼', '虾', '蟹', '蛋', '奶', '鸡', '鸭', '牛', '猪', '羊', '菜', '葱', '姜', '蒜', '果', '番茄', '西红柿', '土豆', '青椒', '萝卜', '黄瓜', '洋葱', '豆腐', '蘑菇', '菌', '蕉', '梨']

/** 「豆」字头但属于生鲜的，先于干货判断 */
const FRESH_EXCEPTIONS = /土豆|豆腐|豆浆|豆芽|豆角|毛豆|豌豆苗/

/** 按名称猜分类：猜不出归「常备辅材」 */
export function guessCategory(foodName) {
  const name = String(foodName ?? '')
  if (FRESH_EXCEPTIONS.test(name)) return '生鲜'
  if (DRY.some((word) => name.includes(word))) return '干货'
  if (SEASONING.some((word) => name.includes(word))) return '调料'
  if (FRESH.some((word) => name.includes(word))) return '生鲜'
  return '常备辅材'
}
