// Christmas card messages: one-tap copy for each message.
(function () {
  var root = document.getElementById("cm-tool");
  if (!root) return;
  root.addEventListener("click", function (e) {
    var b = e.target.closest(".cm-copy"); if (!b) return;
    var text = b.previousElementSibling.textContent;
    function done() {
      Array.prototype.forEach.call(root.querySelectorAll(".cm-copy.on"), function (x) { x.classList.remove("on"); x.textContent = "Copy"; });
      b.classList.add("on"); b.textContent = "Copied";
      try { if (window.gtag) window.gtag("event", "card_message_copy", { section: b.closest("section").id }); } catch (er) {}
    }
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { window.prompt("Copy this:", text); });
    else window.prompt("Copy this:", text);
  });
})();
