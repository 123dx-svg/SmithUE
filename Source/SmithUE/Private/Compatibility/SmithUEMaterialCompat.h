// Copyright 2026, 123dx-svg. MIT License.
#pragma once

#include "Materials/Material.h"
#include "Materials/MaterialExpression.h"

namespace SmithUE::Compat
{
#if SMITHUE_UE58
    constexpr EShaderPlatform ShaderPlatforms[] = { SP_PCD3D_SM5, SP_PCD3D_SM6 };
    constexpr auto BeforeTonemapping = BL_SceneColorAfterDOF;
    constexpr auto AfterTonemapping = BL_SceneColorAfterTonemapping;
    constexpr auto BeforeTranslucency = BL_SceneColorBeforeDOF;
#else
    constexpr ERHIFeatureLevel::Type ShaderPlatforms[] = { ERHIFeatureLevel::SM5, ERHIFeatureLevel::SM6 };
    constexpr auto BeforeTonemapping = BL_BeforeTonemapping;
    constexpr auto AfterTonemapping = BL_AfterTonemapping;
    constexpr auto BeforeTranslucency = BL_BeforeTranslucency;
#endif

    inline int32 CountInputs(UMaterialExpression* Expression)
    {
#if SMITHUE_UE58
        return Expression->CountInputs();
#else
        return Expression->GetInputs().Num();
#endif
    }

    inline void SetUsage(UMaterial* Material, EMaterialUsage Usage)
    {
#if SMITHUE_UE58
        Material->SetMaterialUsage(Usage);
#else
        bool bNeedsRecompile = false;
        Material->SetMaterialUsage(bNeedsRecompile, Usage);
#endif
    }
}
