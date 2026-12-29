// 启动前的兼容检测与舞台尺寸。必须在核心脚本之前执行。
(function () {
  // Flex gap 不能只靠语法检测。实测子项间距后再决定是否启用增强样式。
  function supportsFlexGap() {
    var flex = document.createElement('div')
    flex.style.position = 'absolute'
    flex.style.visibility = 'hidden'
    flex.style.display = 'flex'
    flex.style.flexDirection = 'column'
    flex.style.rowGap = '1px'
    flex.appendChild(document.createElement('div'))
    flex.appendChild(document.createElement('div'))
    document.body.appendChild(flex)
    var supported = flex.scrollHeight === 1
    flex.parentNode.removeChild(flex)
    return supported
  }

  if (supportsFlexGap()) {
    document.documentElement.className += ' supports-flex-gap'
  }

  // 用舞台实际宽度生成 --u，替代 Chrome 61 不支持的容器单位。
  window.fitStage = function fitStage() {
    var stage = document.getElementById('game')
    if (!stage) return
    var width = window.innerWidth || document.documentElement.clientWidth
    var height = window.innerHeight || document.documentElement.clientHeight
    var stageWidth = Math.min(width, height * 9 / 16)
    var stageHeight = stageWidth * 16 / 9
    stage.style.width = stageWidth + 'px'
    stage.style.height = stageHeight + 'px'
    stage.style.setProperty('--u', (stageWidth / 100) + 'px')
  }

  window.fitStage()
  window.addEventListener('resize', window.fitStage)
  window.addEventListener('orientationchange', window.fitStage)
})()
