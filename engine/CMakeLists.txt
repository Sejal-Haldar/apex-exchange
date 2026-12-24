cmake_minimum_required(VERSION 3.16)
project(apex_engine VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
    add_compile_options(-O3 -Wall -Wextra -Wpedantic)
elseif(MSVC)
    add_compile_options(/O2 /W4)
endif()

add_library(apex_core STATIC
    src/order_book.cpp
    src/matching_engine.cpp
)
target_include_directories(apex_core PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/include)
set_target_properties(apex_core PROPERTIES POSITION_INDEPENDENT_CODE ON)

option(BUILD_TESTS "Build standalone C++20 unit tests" ON)
if(BUILD_TESTS)
    enable_testing()
    add_executable(test_order_book tests/test_order_book.cpp)
    target_link_libraries(test_order_book PRIVATE apex_core)
    add_test(NAME OrderBookUnitTests COMMAND test_order_book)
endif()

option(BUILD_PYTHON_BINDINGS "Build pybind11 apex_engine module" ON)
if(BUILD_PYTHON_BINDINGS)
    find_package(Python3 COMPONENTS Interpreter Development QUIET)
    find_package(pybind11 CONFIG QUIET)
    if(pybind11_FOUND)
        pybind11_add_module(apex_engine bindings/pybind_module.cpp)
        target_link_libraries(apex_engine PRIVATE apex_core)
    endif()
endif()
