import sys
from pathlib import Path
from setuptools import setup
from pybind11.setup_helpers import Pybind11Extension, build_ext

HERE = Path(__file__).parent.resolve()

extra_compile_args = ["/std:c++20", "/O2"] if sys.platform == "win32" else ["-std=c++20", "-O3", "-Wall"]

ext_modules = [
    Pybind11Extension(
        "apex_engine",
        sources=[
            "src/order_book.cpp",
            "src/matching_engine.cpp",
            "bindings/pybind_module.cpp",
        ],
        include_dirs=[str(HERE / "include")],
        extra_compile_args=extra_compile_args,
        cxx_std=20,
    ),
]

setup(
    name="apex-engine",
    version="1.0.0",
    description="APEX EXCHANGE C++20 Matching Engine",
    ext_modules=ext_modules,
    cmdclass={"build_ext": build_ext},
    zip_safe=False,
)
