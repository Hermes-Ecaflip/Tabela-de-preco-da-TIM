import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class TemaNatalTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (ROOT / "index.html").read_text(encoding="utf-8")
        cls.css = (ROOT / "style.css").read_text(encoding="utf-8")

    def test_temporada_definida_antes_da_pintura(self):
        head = self.html.split("</head>")[0]
        self.assertIn("dataset.season = 'natal'", head)
        self.assertIn("get('natal')", head)

    def test_decoracao_nao_e_lida_por_leitor_de_tela(self):
        for classe in ("xmas-sky", "xmas-header"):
            self.assertRegex(self.html, rf'class="{classe}" aria-hidden="true"')

    def test_estilos_de_natal_ficam_restritos_a_temporada(self):
        bloco = self.css.split("TEMPORADA DE NATAL", 1)[1].split("Correções de usabilidade mobile", 1)[0]
        for seletor in re.findall(r"^([^@/\s}][^{}]*)\{", bloco, flags=re.MULTILINE):
            for parte in seletor.split(","):
                parte = parte.strip()
                if parte.startswith((".brand-logo", ":root[data-theme")) or parte in (
                    ".xmas-sky", ".xmas-header", ".xmas-greeting", "from", "to") or re.match(r"^[\d%, ]+$", parte):
                    continue
                self.assertTrue(parte.startswith(':root[data-season="natal"]'), parte)

    def test_ha_suporte_a_menos_movimento(self):
        bloco = self.css.split("TEMPORADA DE NATAL", 1)[1]
        self.assertIn("@media (prefers-reduced-motion: reduce)", bloco)

    def test_neve_fica_atras_do_conteudo(self):
        self.assertRegex(self.css, r"\.xmas-sky \{\s*position: fixed; inset: 0; z-index: 0;")
        self.assertIn(':root[data-season="natal"] .site-main', self.css)

    def test_logo_usa_arquivo_e_nao_imitacao(self):
        self.assertIn('src="assets/logo-tim.png"', self.html)
        self.assertTrue((ROOT / "assets" / "logo-tim.png").exists())
        self.assertIn('class="brand-logo" role="img" aria-label="TIM"', self.html)
        self.assertNotIn("brand-logo-bars", self.html)
        self.assertIn("object-fit: contain", self.css)

    def test_html_sem_quebra_de_linha_literal(self):
        self.assertNotIn("\\n  <script", self.html)
        self.assertRegex(self.html, r'src="comissionamento\.js\?v=[0-9a-f]{12}"')


if __name__ == "__main__":
    unittest.main()
